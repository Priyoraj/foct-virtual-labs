"""FoCT Virtual Labs - exam mode: state, options, the students who signed in, their submissions,
incidents and locks.

While exam mode is on, every lab page blocks copy and paste and shows an exam watermark
(web/assets/js/exam.js), no lab has examples (the server sends the labs' example files empty and leaves out
the teacher's; EXAMPLE_STUBS below), and the teacher's options add more safeguards:
  - only the labs chosen for the exam are served (enforced here, by the server);
  - with "students sign in": each student enters name, enrolment no. (and the Exam PIN, if set),
    only allowed PCs may sign in, and the server serves the labs only to signed-in PCs that are not
    locked and keep checking in; their work is collected into
    submissions/<exam title>/<Name>_<Enrolment>/ and downloaded as <exam title>.zip;
  - a time limit: when it runs out the work is collected and the labs lock;
  - pages report incidents (leaving the exam, developer tools, removed protections, big insertions,
    a second screen, blocked actions). Developer tools or removed protections lock the student at
    once; the lock lifts when the page is back to normal, or when the teacher lets them back in;
  - the teacher can lock or unlock a student and send a message to every screen.
Only the Python standard library is used.
"""
import base64
import csv
import hashlib
import io
import ipaddress
import json
import os
import re
import secrets
import shutil
import tempfile
import threading
import time
import zipfile
from pathlib import Path
from urllib.parse import parse_qs, quote, urlencode

UPLOAD_MAX = 50 * 1024 * 1024          # one file
STUDENT_MAX = 300 * 1024 * 1024        # everything one student sends in one exam
# A student who signs in again on the same PC (after a restart or a power cut, say) starts in a browser
# without their drafts. What they sent before moves to a folder of its own, so nothing is replaced, and
# their lab drafts (up to RESTORE_MAX each) go back to the page, which puts them back into the labs.
EARLIER = "Earlier work until"
RESTORE_MAX = 1024 * 1024
OFFICE_MAX = 10 * 1024 * 1024          # Word, Excel and PowerPoint files have pictures in them
DRAFT_DIRS = ("C", "C++", "Java", "Python", "R", "Lex & Yacc", "SQL", "MongoDB", "SPICE", "Network", "OS Lab", "Linux Lab", "System Software",
              "8086 Lab", "IoT Lab", "Diagrams", "Office", "Octave", "Prolog", "Verilog", "Web", "Assembly", "Blockchain", "Git", "Quantum")
GRACE = 120                            # seconds after the exam ends during which late uploads still count
STALE = 45                             # seconds without a check-in before a signed-in PC loses the labs
EVENTS_KEPT = 300                      # per student; the counters keep counting
BLOCKED_EXT = {".exe", ".com", ".bat", ".cmd", ".ps1", ".psm1", ".vbs", ".vbe", ".jse", ".wsf", ".wsh", ".msi",
               ".msp", ".scr", ".pif", ".lnk", ".dll", ".cpl", ".hta", ".reg", ".sys", ".scf", ".url"}
WIN_BAD = re.compile(r'[<>:"/\\|?*\x00-\x1f\x7f]')
RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
# Letters of any script. The vowel signs of Bengali, Assamese, Hindi and the other Indian scripts do not count as \w.
NAME_RE = re.compile("[\\w .'\u2019\\-\u0900-\u0dff\u200c\u200d]{2,80}")
ENROL_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9/._ \-]{1,39}")

LABS = {"c": "C", "cpp": "C++", "java": "Java", "python": "Python IDE", "jupyter": "Jupyter", "r": "R",
        "octave": "Octave", "prolog": "Prolog",
        "web": "Web Programming", "git": "Git Lab",
        "sql": "SQL", "mongo": "MongoDB",
        "oslab": "OS Lab", "linux": "Linux Lab",
        "syssoft": "System Software Lab", "lex": "Lex & Yacc", "cdtools": "Compiler tools",
        "netsim": "Network simulator", "packets": "Packet analyzer",
        "spice": "SPICE", "circuit": "Circuit simulator", "verilog": "Verilog", "i8086": "8086 Lab", "asm": "MIPS and RISC-V", "iot": "IoT Lab",
        "chain": "Blockchain Lab", "quantum": "Quantum Circuits",
        "office": "Office", "drawio": "Diagrams"}
# The home page's groups of labs (web/index.html), in its order: the exam and examples pages show the labs in them
CATEGORIES = [("Programming", ["c", "cpp", "java", "python", "jupyter", "r", "octave", "prolog"]),
              ("Web and version control", ["web", "git"]),
              ("Databases", ["sql", "mongo"]),
              ("Operating systems and Linux", ["oslab", "linux"]),
              ("System software and compiler design", ["syssoft", "lex", "cdtools"]),
              ("Computer networks", ["netsim", "packets"]),
              ("Electronics, digital design, processors and IoT", ["spice", "circuit", "verilog", "i8086", "asm", "iot"]),
              ("Blockchain and quantum computing", ["chain", "quantum"]),
              ("Office and diagrams", ["office", "drawio"])]
CODE_LABS = {"c", "cpp", "java", "python", "r", "lex", "octave", "prolog", "verilog"}
NEEDS = [   # URL prefix -> the labs that use it (first match wins)
    # hints.js, for every language, loads the list of R's packages; R in notebooks needs it too
    *((f"/apps/code/{f}.js", CODE_LABS | {"jupyter"}) for f in ("hints", "runners/r-packages", "runners/stdin")),
    ("/apps/code/runners/r-", {"r", "jupyter"}), ("/apps/code/console.js", CODE_LABS | {"asm"}),
    ("/apps/code/", CODE_LABS), ("/apps/notebook/", {"jupyter"}), ("/apps/sql/", {"sql"}), ("/apps/mongo/", {"mongo"}),
    ("/apps/cdtools/", {"cdtools"}), ("/apps/spice/", {"spice"}), ("/apps/circuit/", {"circuit"}),
    ("/apps/netsim/", {"netsim"}), ("/apps/packets/", {"packets"}), ("/apps/oslab/", {"oslab"}),
    ("/apps/linux/", {"linux"}), ("/apps/syssoft/", {"syssoft"}), ("/apps/i8086/", {"i8086"}), ("/apps/drawio/", {"drawio"}), ("/apps/office/", {"office"}),
    ("/apps/iot/", {"iot"}), ("/runtimes/iot/", {"iot"}), ("/__cloud", {"iot"}),
    ("/apps/web/", {"web"}), ("/apps/git/", {"git"}), ("/apps/asm/", {"asm"}), ("/apps/chain/", {"chain"}), ("/apps/quantum/", {"quantum"}),
    ("/vendor/monaco/", CODE_LABS | {"sql", "mongo", "spice", "oslab", "syssoft", "i8086", "iot", "web", "git", "asm", "chain", "quantum"}),
    ("/runtimes/oslab/", {"oslab", "linux", "syssoft", "i8086"}), ("/runtimes/dos/", {"i8086"}),
    ("/runtimes/linuxlab/", {"linux"}),
    ("/runtimes/clang/", {"c", "cpp", "lex", "iot"}), ("/runtimes/lexyacc/", {"lex"}),
    ("/runtimes/teavm/", {"java"}), ("/runtimes/javabox/", {"java"}), ("/runtimes/h2/", {"java"}),
    ("/runtimes/iverilog/", {"verilog"}), ("/runtimes/swipl/", {"prolog"}), ("/runtimes/octave", {"octave"}), ("/runtimes/asm/", {"asm"}),
    ("/runtimes/php/", {"web"}), ("/runtimes/weblibs/", {"web"}), ("/runtimes/git/", {"git"}), ("/runtimes/solidity/", {"chain"}),
    ("/runtimes/pyodide/", {"python", "jupyter", "iot", "octave"}), ("/runtimes/pywheels/", {"python", "jupyter"}),
    ("/runtimes/webr/", {"r", "jupyter"}), ("/runtimes/rpackages/", {"r", "jupyter"}),
    ("/runtimes/sql/", {"sql"}), ("/runtimes/mongo/", {"mongo"}), ("/runtimes/viz/", {"cdtools"}),
    ("/runtimes/spice/", {"spice"}), ("/runtimes/wiregasm/", {"packets"}),
]
AGENT_STALE = 20                       # seconds without a beat before a PC's exam helper counts as stopped
SAVE_EVERY = 0.5                       # the state is written to disk at most this often, in the background
                                       # (500 exam helpers check in about 170 times a second)
# Several lab servers (cluster.py): what changed goes to the others every PUSH_EVERY seconds, and every SYNC_EVERY
# seconds each server compares everything with each other one (what a lost message missed, and the files).
PUSH_EVERY = 1.0
SYNC_EVERY = 15
REMOTE_AGENT_STALE = 60                # an exam helper checking in with another lab server counts for this long
# What the servers share about the exam itself (the newest change wins); the submissions folder is each server's own
SHARED_STATE = ("on", "title", "since", "ended", "id", "register", "labs", "code", "allow", "ends_at", "opts", "message")
# Programs the exam helper closes (and keeps closed) on the student's PC. The teacher can change the list.
HELPER_KILL = ("notepad.exe, notepad++.exe, wordpad.exe, write.exe, code.exe, devenv.exe, sublime_text.exe, atom.exe, "
               "pycharm64.exe, idea64.exe, eclipse.exe, netbeans64.exe, codeblocks.exe, devcpp.exe, winword.exe, "
               "excel.exe, powerpnt.exe, onenote.exe, soffice.exe, soffice.bin, wps.exe, chrome.exe, firefox.exe, "
               "opera.exe, brave.exe, vivaldi.exe, iexplore.exe, whatsapp.exe, telegram.exe, discord.exe, skype.exe, "
               "teams.exe, ms-teams.exe, zoom.exe, anydesk.exe, teamviewer.exe, rustdesk.exe, quickassist.exe, "
               "mstsc.exe, snippingtool.exe, screensketch.exe, screenclippinghost.exe, sharex.exe, greenshot.exe, "
               "obs64.exe, obs32.exe, cmd.exe, powershell.exe, pwsh.exe, windowsterminal.exe, wt.exe, taskmgr.exe, "
               "regedit.exe, procexp.exe, procexp64.exe, processhacker.exe, systeminformer.exe, calculatorapp.exe, calc.exe")
EXE_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9._+\-]{0,60}\.(exe|bin)")
OPTS = {"block_open": True,      # opening files from the PC / pen drive
        "sample_captures": False,  # the Packet Analyzer's sample captures (examples, so off unless the exam needs them)
        "block_keys": True,      # right-click menu, developer-tools and view-source keys, printing
        "tamper_lock": True,     # lock on developer tools or removed protections
        "unlock": "auto",        # "auto": when back to normal; "teacher": only when the teacher lets them back in
        "leave": "log",          # leaving the exam window: "log", "warn" or "lock" (after leave_limit times)
        "leave_limit": 3,
        "fullscreen": False,     # the exam runs full screen
        "chromium_only": False,  # only Chromium browsers (Edge, Chrome) can take the exam: they support every safeguard
        "helper": False,         # students must run the exam helper (exam-helper.vbs) on their Windows PC
        "helper_taskmgr": True,  # ... which turns off Task Manager and the clipboard history during the exam
        "helper_admin": True,    # ... and, with administrator rights: developer tools off, USB drives blocked
        "helper_internet": True,  # ... and, with administrator rights: no internet on the PC, the lab network still works
        "helper_usb": "pause",   # a USB drive on the PC: "pause" the exam there while it is connected, or "note" it
        "helper_kill": HELPER_KILL,
        "helper_servers": ""}    # the lab's other servers ("http://host:port ..."): if this one stops, the helper moves there
# Examples are never available during an exam: the labs' own and the ones a teacher added (examples.py). On the
# students' PCs these example files of the labs come empty, so the labs start with no examples, and the ready-made
# circuits, diagram templates and sample captures are not sent at all. Paths are relative to web/, in lower case.
EXAMPLE_STUBS = {
    "apps/code/examples.js": "export const EXAMPLES = {};\n",
    "apps/code/lexyacc-examples.js": "export const EXAMPLES = {};\n",
    "apps/code/verilog-examples.js": "export const EXAMPLES = {};\n",
    "apps/code/prolog-examples.js": "export const EXAMPLES = {};\n",
    "apps/code/octave-examples.js": "export const EXAMPLES = {};\n",
    "apps/web/examples.js": "export const EXAMPLES = {};\n",
    "apps/asm/examples.js": "export const EXAMPLES = {};\n",
    "apps/chain/examples.js": "export const EXAMPLES = [], START = \"// SPDX-License-Identifier: MIT\\npragma solidity ^0.8.0;\\n\\ncontract Main {\\n\\n}\\n\";\n",
    "apps/git/examples.js": "export const EXAMPLES = [];\n",
    "apps/quantum/examples.js": "export const EXAMPLES = {};\n",
    "apps/oslab/examples.js": "export const EXAMPLES = [];\n",
    "apps/linux/examples.js": "export const EXAMPLES = [];\n",
    "apps/syssoft/examples.js": "export const EXAMPLES = [];\n",
    "apps/i8086/examples.js": "export const EXAMPLES = [];\n",
    "apps/iot/examples.js": "export const EXAMPLES = [];\n",
    "apps/sql/examples.js": "export const EXAMPLES = {};\n",
    "apps/mongo/examples.js": "self.FOCT_MONGO_EXAMPLES = [];\n",
    "apps/spice/examples.js": "export const EXAMPLES = {};\n",
    "apps/netsim/examples.js": "export const EXAMPLES = {};\n",
    "apps/cdtools/examples.js": "export const GRAMMARS = [], OP_GRAMMARS = [], REGEXES = [], PROGRAMS = [];\n",
    "apps/packets/samples/samples.json": "[]\n",
    "apps/circuit/circuitjs116/setuplist.txt": "### setuplist.txt first line must be a comment\n",
    "apps/drawio/templates/index.xml": "<templates></templates>\n",
}
# Sent empty during an exam only (not when a teacher hides a lab's examples): the hints and checks of the Linux, System
# Software, 8086 and IoT Labs, and the System Software Lab's tools (they work out a practical's tables)
EXAM_STUBS = {"apps/linux/checks.txt": "# During an exam there are no hints or checks.\n",
              "apps/syssoft/checks.js": "export const CHECKS = {};\n",
              "apps/syssoft/tools.js": "export const NONE = true;\n",
              "apps/i8086/checks.js": "export const CHECKS = {};\n",
              "apps/iot/checks.js": "export const CHECKS = {};\n"}
# draw.io and the circuit simulator run without their service workers, which showed old copies of their pages, without
# the exam mode. These files remove one that a PC still has, so they are sent in every state of an exam.
WORKER_REMOVERS = ("/apps/drawio/service-worker.js", "/apps/circuit/service-worker.js")
EXAMPLE_DIRS = ("apps/packets/samples/", "apps/circuit/circuitjs116/circuits/", "apps/drawio/templates/")
NO_EXAMPLES = "Examples are not available during the exam."
EVENT_KINDS = {"left", "fullscreen", "devtools", "tamper", "bigins", "screen2", "blocked"}
EVENT_NAMES = {"left": "Left the exam window", "fullscreen": "Left full screen", "devtools": "Developer tools opened",
               "tamper": "Exam protection changed", "bigins": "Large insertion in an editor", "screen2": "Second screen",
               "blocked": "Blocked", "stale": "Stopped checking in", "lock": "Locked", "unlock": "Unlocked",
               "timeup": "Time up", "usb": "USB drive connected", "kiosk": "Exam browser closed",
               "closed": "Programs closed by the exam helper", "helper": "Exam helper", "again": "Signed in again",
               "moved": "Moved to another lab server"}


def safe_name(text, fallback="file", limit=100):
    """A file or folder name that is valid on Windows, Linux and macOS."""
    s = re.sub(r"\s*:\s*", " - ", str(text))                      # "C: Practical" -> "C - Practical"
    s = re.sub(r"\s+", " ", WIN_BAD.sub("-", s)).strip().strip(".").strip()
    s = s[:limit].rstrip(". ")
    if not s:
        s = fallback
    if s.split(".")[0].upper() in RESERVED:
        s = "_" + s
    return s


def safe_relpath(path):
    """'Python/main.py' style path inside a student's folder, or None if it is not acceptable."""
    parts = [p for p in str(path).replace("\\", "/").split("/") if p not in ("", ".")]
    if not parts or len(parts) > 6 or ".." in parts:
        return None
    rel = "/".join(safe_name(p, limit=120) for p in parts)
    if len(rel) > 240 or Path(rel).suffix.lower() in BLOCKED_EXT or rel.startswith("_student"):
        return None
    return rel


def put_in_place(tmp, target, patience=5.0):
    """os.replace, but patient: Windows refuses it while somebody reads the target (the submissions zip, a virus
    scanner)."""
    end, wait = time.monotonic() + patience, 0.02
    while True:
        try:
            return os.replace(tmp, target)
        except PermissionError:
            if time.monotonic() + wait > end:
                raise
            time.sleep(wait)
            wait = min(0.5, 2 * wait)


def move_file(src, dst):
    """Into another folder. For the same reason a file that somebody is reading is copied instead."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.replace(src, dst)
    except PermissionError:
        shutil.copyfile(src, dst)


def beside(rel):
    """Where a newer version goes while the older one cannot be replaced: 'Office/Report (newer).docx'."""
    p = Path(rel)
    return p.with_name(f"{p.stem} (newer){p.suffix}").as_posix()


def clean_student(name, enrolment):
    name = re.sub(r"\s+", " ", str(name or "")).strip()
    enrolment = re.sub(r"\s+", " ", str(enrolment or "")).strip().upper()
    if not NAME_RE.fullmatch(name) or not re.search(r"[^\W\d_]", name):
        raise ValueError("Enter your full name (letters, spaces, dots or hyphens).")
    if not ENROL_RE.fullmatch(enrolment):
        raise ValueError("Enter your enrolment number (letters, digits, / - or .).")
    return name, enrolment


def parse_allow(text):
    """'192.168.1.20-192.168.1.110, 10.0.5.0/24, 192.168.1.5' -> [(first, last), ...] as integers."""
    ranges = []
    for part in re.split(r"[,;\s]+", str(text or "").strip()):
        if not part:
            continue
        if "/" in part:
            net = ipaddress.ip_network(part, strict=False)
            ranges.append((int(net.network_address), int(net.broadcast_address)))
        elif "-" in part:
            a, b = part.split("-", 1)
            lo, hi = int(ipaddress.ip_address(a.strip())), int(ipaddress.ip_address(b.strip()))
            ranges.append((min(lo, hi), max(lo, hi)))
        else:
            ip = int(ipaddress.ip_address(part))
            ranges.append((ip, ip))
    return ranges


def ip_allowed(ip, ranges):
    if not ranges:
        return True
    try:
        n = int(ipaddress.ip_address(ip))
    except ValueError:
        return False
    return any(lo <= n <= hi for lo, hi in ranges)


def labs_for(path, query, page):
    """The labs a request belongs to, or None for shared files (portal, help, assets)."""
    if page and path.startswith("/apps/code/"):
        lang = (parse_qs(query).get("lang") or ["c"])[0]
        return {lang if lang in CODE_LABS else "c"}
    for prefix, labs in NEEDS:
        if path.startswith(prefix):
            return labs
    return None


def server_list(text):
    """The lab's other servers, from what the teacher typed: ['http://host:port', ...]. A missing port is
    the lab server's usual one (8080, or 8443 for https). Raises ValueError for a typing mistake."""
    out = []
    for part in re.split(r"[\s,;]+", str(text or "")):
        part = part.strip().rstrip("/")
        if not part:
            continue
        if not re.match(r"https?://", part, re.I):
            part = "http://" + part
        m = re.fullmatch(r"(https?)://([A-Za-z0-9][A-Za-z0-9.\-]*)(?::(\d{1,5}))?", part, re.I)
        if not m:
            raise ValueError(f"Please check the other lab servers: {part} is not an address like http://192.168.1.11:8080.")
        scheme = m.group(1).lower()
        url = f"{scheme}://{m.group(2).lower()}:{m.group(3) or (8443 if scheme == 'https' else 8080)}"
        if url not in out:
            out.append(url)
    if len(out) > 8:
        raise ValueError("Please check the other lab servers: at most 8.")
    return out


def chromium_browser(user_agent):
    """Edge, Chrome and the other Chromium browsers (by what the browser says it is)."""
    ua = str(user_agent or "")
    return bool(re.search(r"(Chrome|Chromium|Edg)/", ua)) and "Firefox/" not in ua


BROWSER_MSG = "This exam needs Microsoft Edge or Google Chrome. Open the lab address in one of them."


def duration(secs):
    secs = int(secs or 0)
    return f"{secs // 60}m {secs % 60:02d}s" if secs >= 60 else f"{secs}s"


class ExamMode:
    def __init__(self, state_file, root):
        self.state_file = Path(state_file)
        self.root = Path(root)
        self.lock = threading.Condition()
        self.state = {"on": False, "title": "", "since": None, "ended": None, "id": None, "folder": None,
                      "register": True, "collect": 0, "labs": None, "code": None, "allow": "", "ends_at": None,
                      "timeup": False, "opts": dict(OPTS), "message": None,
                      "rev": [0, ""]}            # when the teacher last changed the exam, and on which lab server
        self.students = {}        # token -> record
        self.agents = {}          # exam helper token -> {ip, pc, user, kiosk, beat, status ...}
        self._ip_agent = {}       # PC address -> its exam helper's token (a PC has one helper at a time)
        self._dirty = False
        try:
            saved = json.loads(self.state_file.read_text(encoding="utf-8"))
            for k in self.state:
                if k in saved:
                    self.state[k] = saved[k]
            self.state["title"] = str(self.state["title"] or "")[:120]
            self.state["opts"] = {**OPTS, **(self.state["opts"] or {})}
            self.agents = saved.get("agents") or {}
            if self.state["folder"]:
                roster = json.loads((self.exam_dir() / ".exam.json").read_text(encoding="utf-8"))
                if roster.get("id") == self.state["id"]:
                    self.students = roster.get("students", {})
        except (OSError, ValueError, AttributeError, TypeError):
            pass
        for t, a in sorted(self.agents.items(), key=lambda kv: kv[1].get("beat", 0)):
            self._ip_agent[a.get("ip")] = t
        self._ranges = self._safe_ranges(self.state["allow"])
        # several lab servers (attach): what was last sent to the others, and the exam helpers that check in with them
        self.cluster = None
        self.me = ""
        self._out_state = False
        self._pushed_v, self._pushed_seen, self._pushed_agents = {}, {}, {}
        self._remote_agents = {}               # server id -> {PC address -> its exam helper, as that server has it}
        self._sync_wake = threading.Event()
        threading.Thread(target=self._save_loop, name="exam-state-writer", daemon=True).start()

    # ------------------------------------------------------------ helpers (call with the lock held)
    @staticmethod
    def _safe_ranges(text):
        try:
            return parse_allow(text)
        except ValueError:
            return []

    def exam_dir(self):
        return self.root / self.state["folder"]

    def _save(self, now=False):
        """Mark the state as changed (lock held). A background thread writes it within SAVE_EVERY seconds,
        so a busy exam does not write the whole roster to disk on every check-in; now=True writes at once."""
        self._dirty = True
        if now:
            self.flush()

    def _save_loop(self):
        while True:
            time.sleep(SAVE_EVERY)
            try:
                self.flush()
            except Exception:  # noqa: BLE001 - never let the writer thread die
                pass

    def flush(self):
        """Write the state and the exam's roster to disk if they changed."""
        with self.lock:
            if not self._dirty:
                return
            self._dirty = False
            state = json.dumps(dict(self.state, agents=self.agents))
            folder = self.exam_dir() if self.state["folder"] else None
            if folder and not self.state["on"] and not folder.is_dir():
                folder = None                         # an ended exam's folder that the teacher deleted stays deleted
            roster = json.dumps({"id": self.state["id"], "title": self.state["title"],
                                 "since": self.state["since"], "students": self.students}) if folder else None
            try:
                tmp = self.state_file.with_name(self.state_file.name + ".tmp")
                tmp.write_text(state, encoding="utf-8")
                os.replace(tmp, self.state_file)
            except OSError:
                self._dirty = True                    # again in a moment
            if folder:
                try:
                    folder.mkdir(parents=True, exist_ok=True)
                    tmp = folder / ".exam.json.tmp"
                    tmp.write_text(roster, encoding="utf-8")
                    os.replace(tmp, folder / ".exam.json")
                except OSError:
                    self._dirty = True

    def _new_folder(self, title):
        base = safe_name(title, fallback="Exam " + time.strftime("%Y-%m-%d %H-%M"))
        name, n = base, 2
        while (self.root / name).exists():
            name, n = f"{base} ({n})", n + 1
        return name

    def _accepting(self):
        s = self.state
        return s["id"] and (s["on"] or (s["ended"] and time.time() - s["ended"] < GRACE))

    def _student(self, token):
        rec = self.students.get(token or "")
        return rec if rec and self._accepting() else None

    def _log(self, rec, kind, detail="", secs=0, eid=None):
        ev = rec.setdefault("events", [])
        ev.append({"t": time.time(), "kind": kind, "detail": str(detail)[:200], "secs": round(secs or 0, 1),
                   "id": eid or secrets.token_hex(5)})            # the same incident on several servers is one
        del ev[:-EVENTS_KEPT]
        self._touch(rec)

    @staticmethod
    def _touch(rec):
        """The record changed in more than its last check-in: the other lab servers get it with the next message."""
        rec["v"] = rec.get("v", 0) + 1

    def _set_lock(self, rec, lock):
        rec["locked"] = lock
        rec["lock_t"] = time.time()
        self._touch(rec)

    def _lock(self, rec, kind, reason, auto):
        if rec.get("locked"):
            return
        self._set_lock(rec, {"kind": kind, "reason": reason, "at": time.time(), "auto": bool(auto)})
        self._log(rec, "lock", reason)

    @staticmethod
    def _counts(rec):
        """The student's incident counts on every lab server together: this server's own, and the others' as they
        last sent them (each server only ever adds to its own)."""
        total = dict(rec.get("counts") or {})
        for counts in (rec.get("cc") or {}).values():
            for k, v in counts.items():
                total[k] = total.get(k, 0) + v
        return total

    def _bump(self):
        """The teacher changed the exam: it goes to the other lab servers, and this change is now the newest."""
        self.state["rev"] = [time.time(), self.me]
        self._out_state = True

    def _tick(self):
        s = self.state
        if s["on"] and s["ends_at"] and not s["timeup"] and time.time() >= s["ends_at"]:
            s["timeup"] = True
            s["collect"] += 1                       # every PC sends its final work
            for rec in self.students.values():      # (one id, so the servers that all noticed it count it once)
                self._log(rec, "timeup", "the time limit ran out", eid=f"timeup-{s['ends_at']}")
            self._save()

    # ------------------------------------------------------------ teacher
    def public(self):
        with self.lock:
            self._tick()
            s = self.state
            return {"on": s["on"], "title": s["title"], "since": s["since"], "id": s["id"],
                    "register": bool(s["register"]), "collect": s["collect"], "labs": s["labs"],
                    "code": bool(s["code"]), "ends_at": s["ends_at"], "timeup": bool(s["timeup"]),
                    "opts": dict(s["opts"]), "message": s["message"]}

    def configure(self, on, title, register=True, labs=None, code=False, allow="", minutes=0, opts=None):
        if labs is not None:
            labs = [x for x in labs if x in LABS] or None
            if labs and set(labs) == set(LABS):
                labs = None
        ranges = parse_allow(allow)                 # raises ValueError for a typing mistake
        o = {**OPTS, **{k: v for k, v in (opts or {}).items() if k in OPTS}}
        o["unlock"] = "teacher" if o["unlock"] == "teacher" else "auto"
        o["leave"] = o["leave"] if o["leave"] in ("log", "warn", "lock") else "log"
        o["leave_limit"] = max(1, min(20, int(o["leave_limit"] or 3)))
        for k in ("block_open", "sample_captures", "block_keys", "tamper_lock", "fullscreen", "chromium_only", "helper",
                  "helper_taskmgr", "helper_admin", "helper_internet"):
            o[k] = bool(o[k])
        o["helper_usb"] = "note" if o["helper_usb"] == "note" else "pause"
        o["helper_kill"] = ", ".join(dict.fromkeys(m.group(0).lower() for m in EXE_RE.finditer(str(o["helper_kill"] or ""))))
        o["helper_servers"] = " ".join(server_list(o.get("helper_servers")))     # raises ValueError for a typing mistake
        with self.lock:
            s = self.state
            title = str(title or "").strip()[:120]
            if on and not s["on"]:                      # a new exam
                now = time.time()
                s.update(on=True, since=now, ended=None, title=title, register=bool(register), collect=0,
                         id=time.strftime("%Y%m%d-%H%M%S-") + secrets.token_hex(2), timeup=False, message=None,
                         ends_at=now + int(minutes) * 60 if int(minutes or 0) > 0 else None)
                self.students = {}
                self.agents = {}
                self._ip_agent = {}
                self._remote_agents = {}
                s["folder"] = self._new_folder(title) if s["register"] else None
                s["code"] = f"{secrets.randbelow(9000) + 1000}" if code else None
            elif on:                                   # changes during the exam
                if register and not s["register"] and not s["folder"]:
                    s["folder"] = self._new_folder(title or s["title"])
                s["register"] = bool(register) or s["register"]
                if title != s["title"] and s["folder"] and not self.students:
                    new = self._new_folder(title)
                    try:
                        if self.exam_dir().exists():
                            os.replace(self.exam_dir(), self.root / new)
                        s["folder"] = new
                    except OSError:
                        pass
                s["title"] = title
                if code and not s["code"]:
                    s["code"] = f"{secrets.randbelow(9000) + 1000}"
                elif not code:
                    s["code"] = None
            elif s["on"]:                              # end the exam; its submissions stay available
                s.update(on=False, ended=time.time())
            if on:
                s["labs"], s["allow"], s["opts"] = labs, str(allow or "").strip()[:500], o
                self._ranges = ranges
            self._bump()
            self._save(now=True)                       # starting, changing and ending an exam are written at once
            return dict(s)

    def add_time(self, minutes):
        with self.lock:
            s = self.state
            if not s["on"]:
                return dict(s)
            now = time.time()
            base = max(s["ends_at"] or now, now) if s["timeup"] else (s["ends_at"] or now)
            s["ends_at"] = base + int(minutes) * 60
            if s["timeup"] and s["ends_at"] > now:
                s["timeup"] = False
            self._bump()
            self._save()
            return dict(s)

    def send_message(self, text):
        text = str(text or "").strip()[:500]
        with self.lock:
            self.state["message"] = {"id": secrets.token_hex(4), "text": text, "at": time.time()} if text else None
            self._bump()
            self._save()
            return self.state["message"]

    def teacher_lock(self, folder, lock):
        with self.lock:
            for rec in self.students.values():
                if rec["folder"] == folder:
                    if lock:
                        self._lock(rec, "teacher", "Paused by your teacher", auto=False)
                    elif rec.get("locked"):
                        rec["left_mark"] = self._counts(rec).get("left", 0)
                        self._set_lock(rec, None)
                        self._log(rec, "unlock", "let back in by the teacher")
                    self._save()
                    return True
            return False

    def collect(self, timeout=25):
        """Ask every page to send its latest work now; wait until the active PCs have answered."""
        with self.lock:
            if not self.state["id"]:
                return {"asked": 0, "answered": 0}
            self.state["collect"] += 1
            n = self.state["collect"]
            self._bump()
            self._save()
            if not self.state["on"]:
                return {"asked": 0, "answered": 0}
            active = [r for r in self.students.values() if time.time() - r["seen"] < 60]
            end = time.time() + timeout
            while time.time() < end and any(r.get("done", 0) < n for r in active):
                self.lock.wait(min(1.0, end - time.time()))
            return {"asked": len(active), "answered": sum(1 for r in active if r.get("done", 0) >= n)}

    # ------------------------------------------------------------ students
    def register(self, exam_id, name, enrolment, code, ip, kiosk="", user_agent=""):
        name, enrolment = clean_student(name, enrolment)
        with self.lock:
            s = self.state
            if not (s["on"] and s["register"] and s["folder"] and exam_id == s["id"]):
                raise PermissionError("This exam is not accepting sign-ins.")
            if s["timeup"]:
                raise PermissionError("The time for this exam is over.")
            if not ip_allowed(ip, self._ranges):
                raise PermissionError("This PC is not one of the exam PCs. Ask your teacher.")
            if s["opts"].get("chromium_only") and not chromium_browser(user_agent):
                raise PermissionError(BROWSER_MSG)
            if s["opts"].get("helper"):
                ag = self._agent_for(ip)
                if not ag or not ag["status"].get("ready"):
                    raise PermissionError("Run the exam helper on this PC first.")
                if str(kiosk or "") != ag["kiosk"]:
                    raise PermissionError("Start the exam in the browser that the exam helper opened.")
            if s["code"] and str(code or "").strip() != s["code"]:
                raise ValueError("The Exam PIN is not right. Look at the board, or ask your teacher.")
            key = re.sub(r"[\s/._-]", "", enrolment)
            same = [(t, r) for t, r in self.students.items() if re.sub(r"[\s/._-]", "", r["enrolment"]) == key]
            for t, r in same:
                if r["ip"] == ip:                       # signing in again on the same PC
                    r.update(name=name, seen=time.time(), id_t=time.time(), at=self.me)
                    kept, restore = self._set_aside(r)
                    self._log(r, "again", f'earlier work kept in "{kept}"' if kept else "")
                    self._note_move(r, ip)
                    self._save()
                    return t, r, restore
            folder = safe_name(f"{name}_{enrolment}", fallback="student", limit=120)
            used = {r["folder"] for r in self.students.values()}
            base, n = folder, 2
            while folder in used:
                folder, n = f"{base} ({n})", n + 1
            token = secrets.token_urlsafe(18)
            rec = self._new_record(name, enrolment, folder, ip)
            self.students[token] = rec
            (self.exam_dir() / folder).mkdir(parents=True, exist_ok=True)
            self._note_move(rec, ip)
            self._save()
            return token, rec, []

    def _new_record(self, name, enrolment, folder, ip, first=None):
        now = time.time()
        return {"name": name, "enrolment": enrolment, "folder": folder, "ip": ip, "first": first or now, "seen": now,
                "saved": None, "files": {}, "done": 0, "locked": None, "events": [], "counts": {},
                # several lab servers: when each file arrived, files moved away (and when), the other servers'
                # incident counts, when the name last changed, and the server the PC works with now
                "file_t": {}, "gone": {}, "cc": {}, "id_t": now, "at": self.me, "v": 1}

    def _note_move(self, rec, ip):
        """The PC came here because its lab server stopped answering: note it with the student (lock held)."""
        ag = self._agent_for(ip) if self.state["opts"].get("helper") else None
        if ag and ag.get("from") and not ag.get("noted"):
            ag["noted"] = True
            self._log(rec, "helper", f"moved here from {ag['from']}, which stopped answering")

    def _set_aside(self, rec):
        """Before a student who signs in again can replace anything: move what they sent so far into
        "Earlier work until <time>". Returns that folder's name (None if nothing was there) and the
        latest version of each lab draft, for the page to put back (lock held)."""
        home = self.exam_dir() / rec["folder"]
        moving = [rel for rel in rec["files"] if not rel.startswith(EARLIER)]
        name = None
        if moving:
            stamp = time.strftime("%H.%M")
            name, n = f"{EARLIER} {stamp}", 2
            while (home / name).exists():
                name, n = f"{EARLIER} {stamp} ({n})", n + 1
            now = time.time()
            file_t, gone = rec.setdefault("file_t", {}), rec.setdefault("gone", {})
            for rel in moving:
                size = rec["files"].pop(rel)
                gone[rel] = now                             # the other lab servers move their copies too
                file_t.pop(rel, None)
                try:
                    move_file(home / rel, home / name / rel)
                except OSError:
                    continue                                # gone already: nothing to keep
                rec["files"][f"{name}/{rel}"] = size
                file_t[f"{name}/{rel}"] = now
            self._touch(rec)
            for rel in moving:                              # folders left empty
                d = (home / rel).parent
                while d != home:
                    try:
                        d.rmdir()
                    except OSError:
                        break
                    d = d.parent
        return name, self._latest_drafts(rec)

    def _latest_drafts(self, rec):
        """The latest version of each lab draft the student sent, for the page to put back (lock held)."""
        home = self.exam_dir() / rec["folder"]
        # Wherever it is now: files moved later come later in rec["files"], so they win. (Signing in twice in a
        # row still finds the work.)
        latest = {}
        for rel, size in rec["files"].items():
            path = rel.split("/", 1)[1] if rel.startswith(EARLIER) and "/" in rel else rel
            top = path.split("/", 1)[0]
            if top in DRAFT_DIRS and size <= (OFFICE_MAX if top == "Office" else RESTORE_MAX):
                latest[path] = rel
        restore = []
        for path, rel in latest.items():
            try:
                if path.startswith("Office/"):
                    restore.append({"path": path, "base64": base64.b64encode((home / rel).read_bytes()).decode("ascii")})
                else:
                    restore.append({"path": path, "data": (home / rel).read_text(encoding="utf-8")})
            except (OSError, UnicodeDecodeError):
                pass
        return restore

    def seen(self, token, ip):
        with self.lock:
            rec = self.students.get(token or "")
            if not rec:
                return None
            rec["seen"] = time.time()
            rec["ip_now"] = ip
            rec["at"] = self.me
            you = {"name": rec["name"], "enrolment": rec["enrolment"], "folder": rec["folder"],
                   "saved": rec["saved"], "locked": rec.get("locked")}
            if rec.pop("stale_logged", None):       # its page was opened after a break, before this check-in, and got
                you["refused"] = True               # none of the lab's files: it loads once more (exam.js)
            return you

    def event(self, token, kind, detail="", count=1, secs=0):
        """A page reports an incident. Returns {"locked": lock or None, "new": locked just now, "who": ...}."""
        with self.lock:
            rec = self.students.get(token or "")
            if not rec or not self.state["on"]:
                return {"locked": None, "new": False, "who": ""}
            before = rec.get("locked")
            kind = kind if kind in EVENT_KINDS else "blocked"
            counts = rec.setdefault("counts", {})
            secs = max(0.0, min(float(secs or 0), 6 * 3600))
            if kind == "blocked":
                what = re.sub(r"[^a-z0-9]", "", str(detail).lower())[:20] or "action"
                n = max(1, min(int(count or 1), 1000))
                counts["blocked_" + what] = counts.get("blocked_" + what, 0) + n
                self._log(rec, kind, f"{what} x{n}")
            else:
                counts[kind] = counts.get(kind, 0) + 1
                if kind == "left":
                    counts["left_s"] = counts.get("left_s", 0) + secs
                self._log(rec, kind, detail, secs)
            o = self.state["opts"]
            if kind in ("devtools", "tamper") and o["tamper_lock"]:
                self._lock(rec, kind, EVENT_NAMES[kind] + (f" ({detail})" if detail else ""), auto=o["unlock"] == "auto")
            left = self._counts(rec).get("left", 0)          # on every lab server the student used
            if kind == "left" and o["leave"] == "lock" and left - rec.get("left_mark", 0) >= o["leave_limit"]:
                self._lock(rec, "left", f"Left the exam window {left} times", auto=False)
            rec["seen"] = time.time()
            self._save()
            after = rec.get("locked")
            return {"locked": after, "new": bool(after and not before), "who": f"{rec['name']} ({rec['enrolment']})"}

    def ok(self, token):
        """The page is back to normal (developer tools closed, protections in place)."""
        with self.lock:
            rec = self.students.get(token or "")
            if rec and rec.get("locked") and rec["locked"].get("auto"):
                self._set_lock(rec, None)
                self._log(rec, "unlock", "back to normal")
                self._save()
            return rec.get("locked") if rec else None

    def gate(self, token, path, query, page, ip="", user_agent=""):
        """None when the request may be served, else (status, message) - the server's own safeguards."""
        labs = labs_for(path, query, page)
        if labs is None or path in WORKER_REMOVERS:
            return None
        with self.lock:
            self._tick()
            s = self.state
            if not s["on"]:
                return None
            if s["labs"] is not None and not labs & set(s["labs"]):
                return 403, "This lab is not part of the exam."
            if page:                                # pages always load, so they can show sign-in or the lock screen
                return None
            if s["timeup"]:
                return 403, "The time for the exam is over."
            if s["opts"].get("chromium_only") and not chromium_browser(user_agent):
                return 403, BROWSER_MSG
            if s["opts"].get("helper"):
                ag = self._agent_for(ip)
                if not ag or not ag["status"].get("ready"):
                    return 403, "Run the exam helper on this PC first."
            if not s["register"]:
                return None
            rec = self.students.get(token or "")
            if not rec:
                return 403, "Sign in to the exam first."
            if rec.get("locked"):
                return 403, "The exam is paused on this PC."
            if time.time() - rec["seen"] > STALE:
                rec.setdefault("stale_logged", time.time())
                self._note_stale(rec)
                return 403, "This PC stopped checking in with the exam."
            return None

    def _note_stale(self, rec):
        """Tell the teacher about a PC that asks for labs without checking in (lock held). A page that is opened again
        after a break (the PC slept, or was restarted) checks in within a moment, so that does not count."""
        t = rec.get("stale_logged")
        if t and t is not True and time.time() - t > 10:
            rec["stale_logged"] = True
            rec.setdefault("counts", {})["stale"] = rec.get("counts", {}).get("stale", 0) + 1
            self._log(rec, "stale", "used the labs without checking in (exam script stopped?)")
            self._save()

    # ------------------------------------------------------------ exam helper (exam-helper.vbs on the PC)
    def _agent_for(self, ip):
        """The running exam helper of this PC (lock held), or None: the one that checks in here, or with another lab
        server of the exam (a PC whose page moved here before its helper did)."""
        ag = self.agents.get(self._ip_agent.get(ip, ""))
        now = time.time()
        if ag and not ag.get("gone") and now - ag["beat"] < AGENT_STALE:
            return ag
        best = None
        for agents in self._remote_agents.values():
            a = agents.get(ip)
            if a and not a.get("gone") and now - a.get("beat", 0) < REMOTE_AGENT_STALE and (not best or a["beat"] > best["beat"]):
                best = a
        return best

    def _students_on(self, ip):
        return [r for r in self.students.values() if (r.get("ip_now") or r["ip"]) == ip]

    def helper_settings(self):
        o = self.state["opts"]
        return {"taskmgr": bool(o["helper_taskmgr"]), "admin": bool(o["helper_admin"]),
                "internet": bool(o.get("helper_internet")), "kill": o["helper_kill"],
                "servers": o.get("helper_servers") or ""}

    def helper_servers(self):
        """The lab's other servers, for the exam helper that this server hands out."""
        with self.lock:
            return (self.state["opts"].get("helper_servers") or "").split()

    def agent_hello(self, ip, info):
        """A PC's exam helper starts. Returns its token, the kiosk key for the exam browser and the settings."""
        with self.lock:
            s = self.state
            if not (s["on"] and s["opts"].get("helper")):
                raise PermissionError("No exam that needs the exam helper is running." if not s["on"]
                                      else "This exam does not use the exam helper.")
            if not ip_allowed(ip, self._ranges):
                raise PermissionError("This PC is not one of the exam PCs. Ask your teacher.")
            pc = re.sub(r"[^\w .\-]", "", str(info.get("pc") or ""))[:40]
            old = next((a for a in self.agents.values() if a["ip"] == ip and a.get("pc") == pc), None)
            if not old:                                # a helper that moved here from another lab server of the exam
                old = next((a for agents in self._remote_agents.values() for a in agents.values()
                            if a.get("ip") == ip and a.get("pc") == pc and a.get("kiosk")), None)
            kiosk = old["kiosk"] if old else secrets.token_urlsafe(12)     # the exam browser keeps working after a restart
            for t in [t for t, a in self.agents.items() if a["ip"] == ip]:
                del self.agents[t]
            token = secrets.token_urlsafe(18)
            now = time.time()
            self._ip_agent[ip] = token
            self.agents[token] = {"ip": ip, "pc": pc, "user": re.sub(r"[^\w .\-@]", "", str(info.get("user") or ""))[:40],
                                  "version": str(info.get("version") or "")[:10], "kiosk": kiosk, "first": now,
                                  "beat": now, "status": {"ready": False},
                                  # the lab server the helper moved away from (it stopped answering)
                                  "from": re.sub(r"[^\w.:/\-]", "", str(info.get("from") or ""))[:80]}
            for rec in self._students_on(ip):
                self._log(rec, "helper", "exam helper started")
            self._save()
            return {"token": token, "kiosk": kiosk, "exam": s["id"], "title": s["title"], **self.helper_settings()}

    def agent_beat(self, token, status):
        """The helper reports what it sees on the PC. Returns whether the exam goes on, and the settings."""
        with self.lock:
            self._tick()
            ag = self.agents.get(token or "")
            s = self.state
            if not ag:
                return {"known": False, "on": s["on"], "end": not s["on"]}
            now = time.time()
            ag["beat"] = now
            old = ag.get("status") or {}
            st = {"ready": bool(status.get("ready")), "browser": bool(status.get("browser")),
                  "taskmgr": bool(status.get("taskmgr")), "admin": bool(status.get("admin")),
                  "devtools": bool(status.get("devtools")), "usbblock": bool(status.get("usbblock")),
                  "netoff": bool(status.get("netoff")),
                  "usb": str(status.get("usb") or "")[:40], "screens": int(status.get("screens") or 0),
                  "problem": str(status.get("problem") or "")[:200], "killed": str(status.get("killed") or "")[:300],
                  "relaunched": int(status.get("relaunched") or 0)}
            ag["status"] = st
            students = self._students_on(ag["ip"])
            seen = ag.setdefault("closed_at", {})          # note each program at most every 2 minutes
            fresh = [n for n in st["killed"].split(",") if n and now - seen.get(n, 0) > 120]
            for n in fresh:
                seen[n] = now
            for rec in students:
                if fresh:
                    self._log(rec, "closed", ", ".join(fresh))
                if st["relaunched"] > (old.get("relaunched") or 0):
                    self._log(rec, "kiosk", "the exam browser was closed and opened again")
                if st["usb"] and st["usb"] != old.get("usb"):
                    rec.setdefault("counts", {})["usb"] = rec.get("counts", {}).get("usb", 0) + 1
                    self._log(rec, "usb", f"drive {st['usb']}")
                if st["screens"] > 1 and (old.get("screens") or 0) <= 1:
                    rec.setdefault("counts", {})["screen2"] = rec.get("counts", {}).get("screen2", 0) + 1
                    self._log(rec, "screen2", f"{st['screens']} screens (exam helper)")
                lk = rec.get("locked")
                if st["usb"] and s["opts"]["helper_usb"] == "pause":
                    self._lock(rec, "usb", f"A USB drive ({st['usb']}) is connected; remove it to continue", auto=True)
                elif not st["usb"] and lk and lk.get("kind") == "usb":
                    self._set_lock(rec, None)
                    self._log(rec, "unlock", "USB drive removed")
            if students or st != old:
                self._save()
            return {"known": True, "on": s["on"], "end": not s["on"], "title": s["title"], **self.helper_settings()}

    def agent_bye(self, token, reason=""):
        with self.lock:
            ag = self.agents.get(token or "")
            if ag:
                ag["gone"] = time.time()
                for rec in self._students_on(ag["ip"]):
                    self._log(rec, "helper", f"exam helper stopped ({str(reason)[:60] or 'PC put back to normal'})")
                self._save()

    def client_agent(self, ip, kiosk, loopback):
        """For the exam page: is this PC's exam helper running, and is this the helper's browser?"""
        with self.lock:
            if not self.state["opts"].get("helper") or loopback:
                return {"ok": True, "ready": True, "kiosk": True, "problem": ""}
            ag = self._agent_for(ip)
            if not ag:
                return {"ok": False, "ready": False, "kiosk": False, "problem": ""}
            st = ag["status"]
            return {"ok": True, "ready": bool(st.get("ready")), "kiosk": bool(kiosk) and kiosk == ag["kiosk"],
                    "problem": st.get("problem", "")}

    def cache_key(self):
        """Part of the runtime cookie: during an exam it changes, so browsers check every file with the server."""
        with self.lock:
            return self.state["id"] if self.state["on"] else ""

    def active(self):
        with self.lock:
            return bool(self.state["on"])

    def example_file(self, rel):
        """During an exam: (200, text) for a lab's example file, which is then sent empty, or (403, message) for a
        ready-made circuit, diagram template or sample capture; None for every other file, and outside exams.
        rel is the file's real path inside web/ (serve.py resolves case, short names and the like first)."""
        rel = rel.replace("\\", "/").lower()
        if rel.endswith((".gz", ".br")):             # the compressed copies setup keeps beside the files
            rel = rel[:-3]
        with self.lock:
            if not self.state["on"]:
                return None
            captures = bool(self.state["opts"].get("sample_captures"))
        if captures and rel.startswith("apps/packets/samples/"):
            return None
        if rel in EXAMPLE_STUBS:
            return 200, EXAMPLE_STUBS[rel]
        if rel in EXAM_STUBS:
            return 200, EXAM_STUBS[rel]
        if rel.startswith(EXAMPLE_DIRS):
            return 403, NO_EXAMPLES
        return None

    def upload(self, token, relpath, length, stream):
        """Write one file from the request body. Raises PermissionError / ValueError with a message."""
        rel = safe_relpath(relpath)
        if rel is None:
            raise ValueError("This file name or type is not accepted.")
        if not 0 <= length <= UPLOAD_MAX:
            raise ValueError(f"Files can be at most {UPLOAD_MAX // 2**20} MB.")
        with self.lock:
            rec = self._student(token)
            if not rec:
                raise PermissionError("Not signed in to the current exam.")
            if sum(rec["files"].values()) - rec["files"].get(rel, 0) + length > STUDENT_MAX:
                raise ValueError(f"You can send at most {STUDENT_MAX // 2**20} MB in this exam.")
            target = self.exam_dir() / rec["folder"] / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=target.parent, prefix=".upload-")
        try:
            left = length
            with os.fdopen(fd, "wb") as f:
                while left > 0:
                    chunk = stream.read(min(left, 256 * 1024))
                    if not chunk:
                        raise ValueError("The upload was cut off.")
                    f.write(chunk)
                    left -= len(chunk)
            try:
                put_in_place(tmp, target)
            except PermissionError:                         # for longer: the teacher has it open in Word, say
                rel = beside(rel)
                target = target.with_name(rel.rsplit("/", 1)[-1])
                put_in_place(tmp, target)
        except BaseException:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise
        with self.lock:
            now = time.time()
            rec["files"][rel] = length
            rec.setdefault("file_t", {})[rel] = now
            rec.setdefault("gone", {}).pop(rel, None)
            spare = beside(rel)
            if spare in rec["files"]:                       # the file could be replaced again
                try:
                    os.unlink(target.with_name(spare.rsplit("/", 1)[-1]))
                    del rec["files"][spare]
                    rec["file_t"].pop(spare, None)
                    rec["gone"][spare] = now
                except OSError:
                    pass
            rec["saved"] = rec["seen"] = now
            rec["at"] = self.me
            self._save()
        return rel

    def done(self, token, n):
        with self.lock:
            rec = self.students.get(token or "")
            if rec:
                if int(n) > rec.get("done", 0):
                    rec["done"] = int(n)
                    self._touch(rec)                        # a teacher waiting on another lab server sees it too
                rec["seen"] = time.time()
                self.lock.notify_all()

    # ------------------------------------------------------------ reports
    @classmethod
    def alerts(cls, rec):
        c = cls._counts(rec)
        out = []
        for kind, label in (("devtools", "Developer tools"), ("tamper", "Protection changed"), ("stale", "Stopped checking in"),
                            ("usb", "USB drive"), ("screen2", "Second screen"), ("bigins", "Large insertion"),
                            ("fullscreen", "Left full screen")):
            if c.get(kind):
                out.append(f"{label} x{c[kind]}")
        if c.get("left"):
            out.append(f"Left the window x{c['left']} ({duration(c.get('left_s', 0))})")
        blocked = sum(v for k, v in c.items() if k.startswith("blocked_"))
        if blocked:
            out.append(f"Blocked actions x{blocked}")
        return out

    def roster(self):
        with self.lock:
            self._tick()
            now = time.time()
            counts = {}
            for r in self.students.values():
                self._note_stale(r)
                k = re.sub(r"[\s/._-]", "", r["enrolment"])
                counts[k] = counts.get(k, 0) + 1
            rows = []
            cl = self.cluster if self.cluster and self.cluster.active() else None
            where = lambda sid: "" if not cl else ("this server" if sid in ("", self.me) else (cl.url_of(sid) or "another server"))  # noqa: E731
            for r in sorted(self.students.values(), key=lambda r: (r["enrolment"], r["first"])):
                rows.append({"name": r["name"], "enrolment": r["enrolment"], "folder": r["folder"],
                             "pc": r.get("ip_now") or r["ip"], "first": r["first"], "seen": r["seen"],
                             "saved": r["saved"], "files": len(r["files"]),
                             "kb": round(sum(r["files"].values()) / 1024),
                             "online": now - r["seen"] < 30,
                             "twice": counts[re.sub(r"[\s/._-]", "", r["enrolment"])] > 1,
                             "locked": r.get("locked"), "alerts": self.alerts(r),
                             "helper": self._helper_row(r.get("ip_now") or r["ip"]), "server": where(r.get("at", "")),
                             "events": [dict(e, name=EVENT_NAMES.get(e["kind"], e["kind"]))
                                        for e in sorted(r.get("events", []), key=lambda e: e["t"])[-12:]]})
            folder = str(self.exam_dir().resolve()) if self.state["folder"] else None
            signed = {r.get("ip_now") or r["ip"] for r in self.students.values()}
            helpers = {a["ip"]: a for agents in self._remote_agents.values() for a in agents.values()}
            helpers.update({a["ip"]: a for a in self.agents.values()})
            pcs = [dict(self._helper_row(a["ip"]) or {}, ip=a["ip"]) for a in helpers.values()
                   if a["ip"] not in signed and not a.get("gone") and now - a["beat"] < AGENT_STALE]
            return {"exam": dict(self.state), "folder": folder, "students": rows, "labs": LABS, "categories": CATEGORIES, "now": now,
                    "helper_pcs": pcs, "helper_kill": HELPER_KILL, "cluster": bool(cl)}

    def _helper_row(self, ip):
        """What the exam helper reports for this PC, for the control page (lock held)."""
        if not self.state["opts"].get("helper"):
            return None
        ag = self._agent_for(ip)
        if not ag:
            return {"running": False}
        st = ag["status"]
        return {"running": True, "ready": st.get("ready"), "pc": ag.get("pc"), "taskmgr": st.get("taskmgr"),
                "admin": st.get("admin"), "devtools": st.get("devtools"), "usbblock": st.get("usbblock"),
                "netoff": st.get("netoff"), "usb": st.get("usb"), "screens": st.get("screens"), "problem": st.get("problem")}

    def zip_file(self, server=None):
        """The exam folder as a zip in a temporary file: <title>/<Name>_<Enrolment>/..., roster.csv, incidents.csv,
        and exam.json (the exam and this server, so zips from several lab servers can be merged:
        server/similarity.py). server: {"name", "address", "version"} of this lab server."""
        with self.lock:
            s = dict(self.state)
            students = [dict(r) for r in self.students.values()]
        if not s["folder"]:
            raise FileNotFoundError("There is no exam with submissions yet.")
        info = self.roster()
        top = safe_name(s["title"] or s["folder"], fallback="Exam")
        stamp = lambda t: time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(t)) if t else ""  # noqa: E731
        out = tempfile.TemporaryFile()
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
            z.writestr(f"{top}/exam.json", json.dumps({
                "app": "FoCT Virtual Labs", "kind": "submissions", "title": s["title"], "id": s["id"],
                "folder": s["folder"], "started": s["since"], "ended": s["ended"], "zipped": time.time(),
                "students": len(info["students"]), "server": server or {}}, indent=1))
            buf = io.StringIO()
            w = csv.writer(buf)
            w.writerow(["Name", "Enrolment no.", "Folder", "PC", "Signed in", "Last saved", "Files", "Size (KB)",
                        "Locked", "Alerts", "Note"])
            for r in info["students"]:
                w.writerow([r["name"], r["enrolment"], r["folder"], r["pc"], stamp(r["first"]), stamp(r["saved"]),
                            r["files"], r["kb"], (r["locked"] or {}).get("reason", ""), "; ".join(r["alerts"]),
                            "signed in on more than one PC" if r["twice"] else ""])
            z.writestr(f"{top}/roster.csv", "﻿" + buf.getvalue())   # BOM: Excel opens it as UTF-8
            buf = io.StringIO()
            w = csv.writer(buf)
            w.writerow(["Name", "Enrolment no.", "Time", "Event", "Detail", "Seconds"])
            for r in sorted(students, key=lambda r: r["enrolment"]):
                for e in r.get("events", []):
                    w.writerow([r["name"], r["enrolment"], stamp(e["t"]), EVENT_NAMES.get(e["kind"], e["kind"]),
                                e.get("detail", ""), e.get("secs") or ""])
            z.writestr(f"{top}/incidents.csv", "﻿" + buf.getvalue())
            base = self.root / s["folder"]
            for r in info["students"]:
                folder = base / r["folder"]
                alerts = "\r\n".join("  " + a for a in r["alerts"]) or "  none"
                z.writestr(f"{top}/{r['folder']}/_student.txt",
                           f"Name: {r['name']}\r\nEnrolment no.: {r['enrolment']}\r\nPC: {r['pc']}\r\n"
                           f"Signed in: {stamp(r['first'])}\r\nLast saved: {stamp(r['saved'])}\r\n"
                           f"Exam: {s['title']}\r\nAlerts:\r\n{alerts}\r\n")
                done = set()
                for _ in range(3):                    # once, but for a student whose files move just now (_set_aside)
                    moved = False
                    for f in sorted(folder.rglob("*")) if folder.is_dir() else []:
                        path = f"{top}/{r['folder']}/{f.relative_to(folder).as_posix()}"
                        if path in done or f.name.startswith((".upload-", ".exam")) or not f.is_file():
                            continue
                        try:                          # read at once, not while it is packed: see put_in_place
                            entry, data = zipfile.ZipInfo.from_file(f, path, strict_timestamps=False), f.read_bytes()
                        except FileNotFoundError:
                            moved = True
                            continue
                        z.writestr(entry, data, zipfile.ZIP_DEFLATED, 6)
                        done.add(path)
                    if not moved:
                        break
        size = out.tell()
        out.seek(0)
        return out, size, f"{top}.zip"

    # ------------------------------------------------------------ several lab servers (cluster.py)
    # Each server keeps the whole exam: the exam itself (the teacher's newest change wins), every student who signed
    # in anywhere and every file they sent. What changes is sent to the other servers once a second, a student's
    # sign-in and each file at once (to at least one other server, before the student's page hears "sent"), and every
    # SYNC_EVERY seconds each server compares everything with each other one and fetches what it misses.
    def attach(self, cluster):
        """Share this server's exams with the lab's other servers (serve.py calls it at start)."""
        self.cluster = cluster
        self.me = cluster.id
        with self.lock:
            for t, r in self.students.items():      # what was here before this start: the comparisons bring it
                self._pushed_v[t] = r.get("v", 0)
                self._pushed_seen[t] = r.get("seen")
        cluster.exam_fn = self.summary
        cluster.listeners.append(lambda url, up: up and self._sync_wake.set())
        threading.Thread(target=self._push_loop, name="exam-cluster-push", daemon=True).start()
        threading.Thread(target=self._sync_loop, name="exam-cluster-sync", daemon=True).start()

    def _clustered(self):
        return bool(self.cluster and self.cluster.active())

    def summary(self):
        """For the other servers and the cluster page: the exam this server runs."""
        with self.lock:
            s = self.state
            now = time.time()
            here = sum(1 for r in self.students.values() if now - r["seen"] < 30 and r.get("at") == self.me)
            return {"id": s["id"], "on": bool(s["on"]), "title": s["title"], "rev": s.get("rev"),
                    "students": len(self.students), "here": here}

    def _export_state(self):
        s = self.state
        return dict({k: s[k] for k in SHARED_STATE}, collect=s["collect"], rev=s.get("rev") or [0, ""])

    def merge_state(self, r):
        """Another lab server's exam. The newest change of the teacher's wins (a new exam replaces the old one here
        too); "collect now" counts only go up. Returns True when something changed here."""
        if not isinstance(r, dict) or "id" not in r:
            return False
        with self.lock:
            s = self.state
            took = False
            if _rev(r.get("rev")) > _rev(s.get("rev")):
                if r["id"] != s["id"]:                 # a new exam (or none): this server's old one is over
                    self.students, self.agents, self._ip_agent, self._remote_agents = {}, {}, {}, {}
                    self._pushed_v, self._pushed_seen = {}, {}
                    s.update(timeup=False, collect=0, folder=None)
                for k in SHARED_STATE:
                    if k in r:
                        s[k] = r[k]
                s["title"] = str(s["title"] or "")[:120]
                s["opts"] = {**OPTS, **(s["opts"] if isinstance(s["opts"], dict) else {})}
                s["labs"] = [x for x in s["labs"] if x in LABS] or None if isinstance(s["labs"], list) else None
                s["allow"] = str(s["allow"] or "")[:500]
                s["rev"] = list(_rev(r.get("rev")))
                if s["id"] and s["register"] and not s["folder"]:
                    s["folder"] = self._new_folder(s["title"])
                self._ranges = self._safe_ranges(s["allow"])
                if s["timeup"] and (not s["ends_at"] or time.time() < s["ends_at"]):
                    s["timeup"] = False                 # the teacher added time
                took = True
            if r.get("id") == s["id"] and int(r.get("collect") or 0) > s["collect"]:
                s["collect"] = int(r["collect"])
                took = True
            if took:
                self.lock.notify_all()
                self._save(now=True)
            return took

    def _export_rec(self, r):
        out = {k: r.get(k) for k in ("name", "enrolment", "folder", "ip", "first", "saved", "done", "locked", "lock_t",
                                     "left_mark", "id_t", "seen", "ip_now", "at")}
        out["events"] = r.get("events") or []
        out["files"] = {rel: [size, (r.get("file_t") or {}).get(rel, 0)] for rel, size in r["files"].items()}
        out["gone"] = dict(r.get("gone") or {})
        out["cc"] = {**(r.get("cc") or {}), self.me: dict(r.get("counts") or {})}
        return out

    def _rec_hash(self, r):
        """Two servers with the same hash have the same record (apart from check-ins and files, compared apart)."""
        x = self._export_rec(r)
        for k in ("seen", "ip_now", "at", "saved", "files"):
            x.pop(k, None)
        x["events"] = sorted(str(e.get("id", "")) for e in x["events"])
        return hashlib.sha1(json.dumps(x, sort_keys=True, default=str).encode()).hexdigest()[:16]

    def merge_records(self, exam_id, recs, sender=""):
        """Students as another lab server has them, merged into this server's. Returns how many it took."""
        if not isinstance(recs, dict):
            return 0
        with self.lock:
            if not exam_id or exam_id != self.state["id"]:
                return 0
            n = 0
            for token, x in list(recs.items())[:5000]:
                if not isinstance(x, dict) or not isinstance(token, str) or not re.fullmatch(r"[\w-]{8,64}", token):
                    continue
                try:
                    self._merge_rec(token, x, sender)
                    n += 1
                except (KeyError, TypeError, ValueError, AttributeError, OSError):
                    continue
            if n:
                self.lock.notify_all()
                self._save()
            return n

    def _merge_rec(self, token, x, sender):
        """(lock held) Nothing here counts as a change of this server's own, so nothing is sent back."""
        r = self.students.get(token)
        if not r:
            folder = safe_name(x["folder"], fallback="student", limit=120)
            r = self._new_record(str(x["name"])[:80], str(x["enrolment"])[:40], folder, str(x["ip"])[:45],
                                 first=float(x["first"]))
            r.update(seen=0, v=0, id_t=float(x.get("id_t") or 0), at=str(x.get("at") or sender)[:16])
            self.students[token] = r
            self._pushed_v[token], self._pushed_seen[token] = 0, 0
            try:
                (self.exam_dir() / folder).mkdir(parents=True, exist_ok=True)
            except OSError:
                pass
        if float(x.get("id_t") or 0) > float(r.get("id_t") or 0):
            r.update(name=str(x["name"])[:80], enrolment=str(x["enrolment"])[:40], ip=str(x["ip"])[:45],
                     id_t=float(x["id_t"]))
        if float(x.get("seen") or 0) > float(r.get("seen") or 0):
            r["seen"] = float(x["seen"])
            r["ip_now"] = str(x.get("ip_now") or r.get("ip_now") or r["ip"])[:45]
            r["at"] = str(x.get("at") or sender)[:16]
            r.pop("stale_logged", None)
            self._pushed_seen[token] = r["seen"]
        if x.get("saved") and float(x["saved"]) > float(r.get("saved") or 0):
            r["saved"] = float(x["saved"])
        if int(x.get("done") or 0) > int(r.get("done") or 0):
            r["done"] = int(x["done"])
        if float(x.get("lock_t") or 0) > float(r.get("lock_t") or 0):
            r["locked"] = x["locked"] if isinstance(x.get("locked"), dict) else None
            r["lock_t"] = float(x["lock_t"])
            r["left_mark"] = int(x.get("left_mark") or 0)
        have = {e.get("id") for e in r.get("events") or []}
        new = [{"t": float(e.get("t") or 0), "kind": str(e.get("kind") or "")[:20], "detail": str(e.get("detail") or "")[:200],
                "secs": float(e.get("secs") or 0), "id": str(e["id"])[:40]}
               for e in (x.get("events") or []) if isinstance(e, dict) and e.get("id") and e["id"] not in have]
        if new:
            ev = (r.get("events") or []) + new
            ev.sort(key=lambda e: e.get("t", 0))
            r["events"] = ev[-EVENTS_KEPT:]
        cc = r.setdefault("cc", {})
        for sid, counts in (x.get("cc") or {}).items():
            if sid == self.me or not isinstance(counts, dict) or not re.fullmatch(r"[0-9a-f]{8}", str(sid)):
                continue
            mine = cc.setdefault(sid, {})
            for k, v in counts.items():
                if isinstance(v, (int, float)) and v > mine.get(k, 0):
                    mine[str(k)[:40]] = v
        # Files moved into "Earlier work until ..." on another server (the student signed in again on a PC there):
        # this server moves its copies the same way. Newer copies of files are fetched by the comparisons.
        gone, file_t = r.setdefault("gone", {}), r.setdefault("file_t", {})
        theirs = x.get("files") or {}
        for rel, t in (x.get("gone") or {}).items():
            rel2 = safe_relpath(rel)
            if not rel2 or float(t) <= gone.get(rel2, 0):
                continue
            gone[rel2] = float(t)
            if rel2 not in r["files"] or file_t.get(rel2, 0) > float(t):
                continue
            home = self.exam_dir() / r["folder"]
            moved = next((e for e in theirs if e.startswith(EARLIER) and e.split("/", 1)[-1] == rel2 and e not in r["files"]), None)
            try:
                if moved and safe_relpath(moved) == moved:
                    move_file(home / rel2, home / moved)
                    r["files"][moved] = r["files"][rel2]
                    file_t[moved] = float(theirs[moved][1])
                else:
                    (home / rel2).unlink()
            except OSError:
                pass
            r["files"].pop(rel2, None)
            file_t.pop(rel2, None)

    def merge_seen(self, exam_id, seen, sender):
        """Check-ins on another server: [time, the PC's address] for each student whose PC works with it."""
        with self.lock:
            if not exam_id or exam_id != self.state["id"] or not isinstance(seen, dict):
                return
            for token, v in seen.items():
                r = self.students.get(token)
                try:
                    if r and float(v[0]) > float(r.get("seen") or 0):
                        r.update(seen=float(v[0]), ip_now=str(v[1])[:45], at=str(sender)[:16])
                        r.pop("stale_logged", None)
                        self._pushed_seen[token] = r["seen"]
                except (TypeError, ValueError, IndexError):
                    continue
            self.lock.notify_all()

    def merge_agents(self, exam_id, agents, sender):
        """The exam helpers that check in with another server (so a page that moved here before its PC's helper did
        is not held back, and the control page shows every PC)."""
        with self.lock:
            if not exam_id or exam_id != self.state["id"] or not isinstance(agents, dict):
                return
            out = {}
            for ip, a in list(agents.items())[:5000]:
                if not isinstance(a, dict):
                    continue
                st = a.get("status") if isinstance(a.get("status"), dict) else {}
                out[str(ip)[:45]] = {"ip": str(ip)[:45], "pc": str(a.get("pc") or "")[:40], "kiosk": str(a.get("kiosk") or "")[:40],
                                     "beat": float(a.get("beat") or 0), "gone": a.get("gone"), "from": str(a.get("from") or "")[:80],
                                     "status": st, "remote": sender}
            self._remote_agents[sender] = out

    def apply_peer(self, msg, sender):
        """A message from another lab server (POST /__cluster/peer/exam)."""
        if not isinstance(msg, dict):
            return
        if msg.get("state"):
            self.merge_state(msg["state"])
        exam = msg.get("exam")
        if msg.get("records"):
            self.merge_records(exam, msg["records"], sender)
        if msg.get("seen"):
            self.merge_seen(exam, msg["seen"], sender)
        if "agents" in msg:
            self.merge_agents(exam, msg["agents"], sender)

    def _outgoing(self, agents_too):
        """(lock taken) What changed here since the last message to the other servers."""
        with self.lock:
            s = self.state
            msg = {"exam": s["id"]}
            if self._out_state:
                msg["state"] = self._export_state()
                self._out_state = False
            recs, seen = {}, {}
            for t, r in self.students.items():
                v = r.get("v", 0)
                if self._pushed_v.get(t) != v:
                    recs[t] = self._export_rec(r)
                    self._pushed_v[t], self._pushed_seen[t] = v, r["seen"]
                elif self._pushed_seen.get(t) != r["seen"] and r.get("at") == self.me:
                    seen[t] = [r["seen"], r.get("ip_now") or r["ip"]]
                    self._pushed_seen[t] = r["seen"]
            if recs:
                msg["records"] = recs
            if seen:
                msg["seen"] = seen
            agents = {a["ip"]: {k: a.get(k) for k in ("pc", "kiosk", "beat", "gone", "from", "status")}
                      for a in self.agents.values() if not a.get("gone")}
            sig = hashlib.sha1(json.dumps({ip: {k: v for k, v in a.items() if k != "beat"} for ip, a in agents.items()},
                                          sort_keys=True, default=str).encode()).hexdigest()
            if agents_too or sig != self._pushed_agents.get("sig"):
                msg["agents"] = agents
                self._pushed_agents["sig"] = sig
            return msg if len(msg) > 1 else None

    def _push_loop(self):
        last_agents = 0.0
        while True:
            time.sleep(PUSH_EVERY)
            try:
                if not self._clustered() or not self.cluster.up():
                    continue
                msg = self._outgoing(time.time() - last_agents > 10)
                if msg:
                    if "agents" in msg:
                        last_agents = time.time()
                    self.cluster.broadcast("/__cluster/peer/exam", msg)
            except Exception:  # noqa: BLE001 - never let it stop
                pass

    def _sync_loop(self):
        while True:
            self._sync_wake.wait(SYNC_EVERY)
            self._sync_wake.clear()
            if not self._clustered():
                continue
            for url in self.cluster.up():
                try:
                    self.sync_with(url)
                except Exception:  # noqa: BLE001 - the next round tries again
                    pass

    def sync_now(self, timeout=20):
        """Compare with every server that is up and fetch what this one misses (before a download, say)."""
        if not self._clustered():
            return
        end = time.time() + timeout
        for url in self.cluster.up():
            if time.time() > end:
                break
            try:
                self.sync_with(url)
            except Exception:  # noqa: BLE001
                pass

    def digest(self):
        """For another server's comparison (GET /__cluster/peer/exam/digest)."""
        with self.lock:
            return {"server": self.me, "state": self._export_state(),
                    "records": {t: {"h": self._rec_hash(r), "f": {rel: (r.get("file_t") or {}).get(rel, 0) for rel in r["files"]}}
                                for t, r in self.students.items()}}

    def records_for(self, exam_id, tokens):
        with self.lock:
            if exam_id != self.state["id"]:
                return {}
            return {t: self._export_rec(self.students[t]) for t in tokens[:500] if t in self.students}

    def sync_with(self, url):
        c = self.cluster
        d = c.get_json(url, "/__cluster/peer/exam/digest", timeout=10)
        self.merge_state(d.get("state") or {})
        with self.lock:
            exam = self.state["id"]
            if not exam or (d.get("state") or {}).get("id") != exam:
                return
            mine = {t: self._rec_hash(r) for t, r in self.students.items()}
        sender = str(d.get("server") or "")[:16]
        theirs = d.get("records") or {}
        want = [t for t, x in theirs.items() if isinstance(x, dict) and mine.get(t) != x.get("h")]
        for i in range(0, len(want), 100):
            got = c.post_json(url, "/__cluster/peer/exam/records", {"exam": exam, "tokens": want[i:i + 100]}, timeout=20)
            self.merge_records(exam, got.get("records") or {}, sender)
        for t, x in theirs.items():
            for rel, ft in ((x or {}).get("f") or {}).items():
                if self._wants_file(t, rel, ft):
                    self._pull_file(url, exam, t, rel)

    def _wants_file(self, token, rel, t):
        try:
            t = float(t)
        except (TypeError, ValueError):
            return False
        with self.lock:
            r = self.students.get(token)
            if not r or safe_relpath(rel) != rel:
                return False
            return t > (r.get("file_t") or {}).get(rel, 0) and t > (r.get("gone") or {}).get(rel, 0)

    def _pull_file(self, url, exam, token, rel):
        st, body, headers = self.cluster.request(url, "GET", "/__cluster/peer/exam/file?" + urlencode({"exam": exam, "t": token, "rel": rel}),
                                                 timeout=60)
        if st == 200:
            self.put_file(exam, token, rel, float(headers.get("X-FoCT-Time") or 0), body)

    def file_for(self, exam_id, token, rel):
        """(path, time it arrived) of a student's file, for another server, or None."""
        with self.lock:
            r = self.students.get(token)
            if exam_id != self.state["id"] or not r or rel not in r["files"]:
                return None
            return self.exam_dir() / r["folder"] / rel, (r.get("file_t") or {}).get(rel, 0)

    def put_file(self, exam_id, token, rel, t, data, ident=None):
        """A student's file from another server: kept unless this server has the same file from later. ident (the
        student, sent with each file) makes the record when this server has not heard of the student yet."""
        rel2 = safe_relpath(rel)
        if not rel2 or rel2 != rel or len(data) > UPLOAD_MAX:
            raise ValueError("bad file")
        with self.lock:
            if not exam_id or exam_id != self.state["id"] or not self.state["folder"]:
                raise PermissionError("another exam")
            r = self.students.get(token)
            if not r and isinstance(ident, dict) and re.fullmatch(r"[\w-]{8,64}", str(token)):
                self._merge_rec(token, dict(ident, events=[], files={}, gone={}, cc={}), "")
                r = self.students[token]
            if not r:
                raise PermissionError("unknown student")
            if t <= (r.get("file_t") or {}).get(rel, 0) or t <= (r.get("gone") or {}).get(rel, 0):
                return False
            target = self.exam_dir() / r["folder"] / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=target.parent, prefix=".upload-")
        try:
            with os.fdopen(fd, "wb") as f:
                f.write(data)
            with self.lock:                             # a newer copy may have come meanwhile
                if t <= (r.get("file_t") or {}).get(rel, 0):
                    os.unlink(tmp)
                    return False
                put_in_place(tmp, target, 0.2)          # or else at the next comparison of the servers
                try:
                    os.utime(target, (t, t))
                except OSError:
                    pass
                r["files"][rel] = len(data)
                r.setdefault("file_t", {})[rel] = t
                r["saved"] = max(float(r.get("saved") or 0), t)
                self._save()
        except BaseException:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise
        return True

    def _ident(self, r):
        return {k: r.get(k) for k in ("name", "enrolment", "folder", "ip", "first", "id_t")}

    def replicate_file(self, token, rel):
        """After a student's upload: the file goes to the other servers, and the student's page hears "sent" once
        at least one of them has it too (when one is up). Returns how many took it."""
        if not self._clustered():
            return 0
        with self.lock:
            r = self.students.get(token or "")
            exam = self.state["id"]
            if not r or rel not in r["files"]:
                return 0
            path, t, ident = self.exam_dir() / r["folder"] / rel, (r.get("file_t") or {}).get(rel, 0), self._ident(r)
        try:
            data = path.read_bytes()
        except OSError:
            return 0
        headers = {"X-FoCT-Exam": exam, "X-FoCT-Student": token, "X-FoCT-Path": quote(rel), "X-FoCT-Time": repr(t),
                   "X-FoCT-Ident": quote(json.dumps(ident))}
        return self.cluster.post_all("/__cluster/peer/exam/file", data, headers, need=1, timeout=min(30.0, 3 + len(data) / 5e6))

    def replicate_record(self, token):
        """After a sign-in: the other servers know the student at once (with the exam, should one not have it yet)."""
        if not self._clustered():
            return 0
        with self.lock:
            r = self.students.get(token or "")
            if not r:
                return 0
            msg = {"exam": self.state["id"], "state": self._export_state(), "records": {token: self._export_rec(r)}}
            self._pushed_v[token] = r.get("v", 0)
        return self.cluster.post_all("/__cluster/peer/exam", json.dumps(msg, separators=(",", ":")).encode(),
                                     {"Content-Type": "application/json"}, need=1, timeout=2.5)

    def sign_for(self, token, rec):
        """The page keeps this with its sign-in: any server of the cluster can check it, even before it has heard of
        the student (the sign-in reached it later, say)."""
        if not self._clustered():
            return ""
        return self.cluster.token_sig(self.state["id"], token, rec["enrolment"], rec["folder"])

    def resume(self, exam_id, token, name, enrolment, folder, sig, ip, came_from="", restore=False):
        """A page that signed in with another server of this exam carries on with this one (its server stopped
        answering, or handed its PCs away): no new sign-in. Returns (record, drafts to put back)."""
        with self.lock:
            s = self.state
            if not (s["id"] and exam_id == s["id"] and s["register"] and s["folder"] and self._accepting()):
                raise PermissionError("This exam is not running on this lab server.")
            rec = self.students.get(token or "")
            if not rec:
                if not (self.cluster and self.cluster.check_token_sig(sig, exam_id, token, enrolment, folder)):
                    raise PermissionError("Sign in to the exam again.")
                name, enrolment = clean_student(name, enrolment)
                rec = self._new_record(name, enrolment, safe_name(folder, fallback="student", limit=120), ip)
                self.students[token] = rec
            if rec.get("at") != self.me or came_from:
                what = re.sub(r"[^\w.:/\-]", "", str(came_from or ""))[:80]
                self._log(rec, "moved", f"now works with this lab server{f' ({what} stopped answering)' if what else ''}")
            rec.update(seen=time.time(), ip_now=ip, at=self.me)
            rec.pop("stale_logged", None)
            self._touch(rec)
            self._save()
            drafts = self._latest_drafts(rec) if restore else []
            folder_path = self.exam_dir() / rec["folder"]
        folder_path.mkdir(parents=True, exist_ok=True)
        return rec, drafts

    def _last_on(self, ip):
        best = (None, None)
        for t, r in self.students.items():
            if (r.get("ip_now") or r["ip"]) == ip and (best[1] is None or r["seen"] > best[1]["seen"]):
                best = (t, r)
        return best

    def known_for(self, ip):
        """The student who last worked on this PC in this exam, for a page that has no sign-in of its own (a new
        browser window, or another server's address): it offers to carry on as them."""
        with self.lock:
            s = self.state
            if not (s["on"] and s["register"] and not s["timeup"]):
                return None
            _, r = self._last_on(ip)
            if not r or time.time() - r["seen"] > 6 * 3600:
                return None
            return {"name": r["name"], "enrolment": r["enrolment"]}

    def resume_ip(self, exam_id, ip, kiosk=""):
        """Carry on as the student who last worked on this PC (the page asked "Continue as ...?"). With the exam
        helper only in the helper's browser. Returns (token, record, drafts to put back)."""
        with self.lock:
            s = self.state
            if not (s["id"] and exam_id == s["id"] and s["on"] and s["register"] and s["folder"] and not s["timeup"]):
                raise PermissionError("This exam is not accepting sign-ins.")
            if s["opts"].get("helper"):
                ag = self._agent_for(ip)
                if not ag or str(kiosk or "") != ag.get("kiosk"):
                    raise PermissionError("Start the exam in the browser that the exam helper opened.")
            token, rec = self._last_on(ip)
            if not rec:
                raise PermissionError("Sign in to the exam.")
            self._log(rec, "moved", "carried on in a new browser window without signing in again")
            rec.update(seen=time.time(), ip_now=ip, at=self.me)
            rec.pop("stale_logged", None)
            self._save()
            return token, rec, self._latest_drafts(rec)

    def page_here(self, ip):
        """True when this PC's exam page works with this server now (the exam helper need not open it again)."""
        with self.lock:
            now = time.time()
            return any((r.get("ip_now") or r["ip"]) == ip and r.get("at") == self.me and now - r["seen"] < 20
                       for r in self.students.values())

    def page_server(self, ip):
        """The id of the lab server this PC's exam page checked in with last, in the last 30 seconds (this server's
        own id included), or None: a page that moved to another server takes its PC's exam helper along."""
        with self.lock:
            now = time.time()
            best = None
            for r in self.students.values():
                if (r.get("ip_now") or r["ip"]) == ip and now - r["seen"] < 30 and (best is None or r["seen"] > best["seen"]):
                    best = r
            return (best.get("at") or self.me) if best else None


def _rev(x):
    """A change's (time, server) for comparing, from what a server sent."""
    try:
        return float(x[0]), str(x[1])
    except (TypeError, ValueError, IndexError, KeyError):
        return 0.0, ""
