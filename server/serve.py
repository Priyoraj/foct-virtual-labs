#!/usr/bin/env python3
"""
FoCT Virtual Labs - LAN web server.

Serves the ./web folder to every PC on the lab network. All compiling and
running happens inside each student's browser, so the server only sends
files: it never runs student work, and stores it only during an exam with
sign-in (exam_mode.py), when the students' work is collected for the teacher.

    python server/serve.py                 # http://<this-pc>:8080
    python server/serve.py --port 80
    python server/serve.py --https         # also https://<this-pc>:8443 (see README)

Only the Python 3.8+ standard library is needed.
"""
import argparse
import datetime
import email.utils
import hashlib
import http.server
import json
import os
import posixpath
import re
import socket
import ssl
import subprocess
import sys
import threading
import time
import urllib.parse
from pathlib import Path

VERSION = "1.0.0"
ROOT = Path(__file__).resolve().parent.parent
DEFAULT_WEB = ROOT / "web"
CERT_DIR = Path(__file__).resolve().parent / "certs"

MIME = {
    ".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
    ".map": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8",
    ".md": "text/markdown; charset=utf-8", ".xml": "application/xml; charset=utf-8",
    ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".gif": "image/gif", ".webp": "image/webp", ".ico": "image/x-icon", ".bmp": "image/bmp",
    ".wasm": "application/wasm", ".woff": "font/woff", ".woff2": "font/woff2",
    ".ttf": "font/ttf", ".otf": "font/otf", ".eot": "application/vnd.ms-fontobject",
    ".zip": "application/zip", ".whl": "application/zip", ".tar": "application/x-tar",
    ".gz": "application/gzip", ".bin": "application/octet-stream", ".data": "application/octet-stream",
    ".pdf": "application/pdf", ".ipynb": "application/json; charset=utf-8",
    ".pcap": "application/vnd.tcpdump.pcap", ".pcapng": "application/octet-stream",
    ".py": "text/x-python; charset=utf-8", ".c": "text/plain; charset=utf-8",
    ".cpp": "text/plain; charset=utf-8", ".h": "text/plain; charset=utf-8",
    ".java": "text/plain; charset=utf-8", ".crt": "application/x-x509-ca-cert",
    ".cer": "application/x-x509-ca-cert", ".webmanifest": "application/manifest+json",
    ".mp4": "video/mp4", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".csv": "text/csv; charset=utf-8",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
}

# Apps that load third-party pages/frames and must not be cross-origin isolated.
NOT_ISOLATED = ("/apps/drawio/", "/apps/office/")

# Third-party folders installed by tools/setup.py. Each has a .foct-version marker, and their
# files only change when setup installs a new version, so browsers may keep them (see send_file).
MANAGED = ("/runtimes/", "/vendor/", "/apps/notebook/", "/apps/office/", "/apps/drawio/", "/apps/circuit/")
# FoCT's own files inside those folders: edited by hand, so always revalidated. The two package lists change
# whenever a teacher adds a Python package on the server (packages.py), so open labs see it at once.
OWN_IN_MANAGED = ("/runtimes/javabox/host.html", "/runtimes/javabox/host.js", "/runtimes/javabox/FoctServer.java", "/runtimes/javabox/AnyDriver.java",
                  "/runtimes/pywheels/index.json", "/apps/notebook/pypi/all.json")
RT_COOKIE = "foct_rt"
RT_MAX_AGE = 30 * 24 * 3600


class RuntimeGeneration:
    """A short hash of every .foct-version marker; it changes whenever tools/setup.py installs or
    updates a third-party component. Re-read at most every 5 seconds."""

    def __init__(self):
        self.lock = threading.Lock()
        self.root, self.checked, self.value = None, -1e9, ""

    def get(self, root):
        now = time.monotonic()
        if root != self.root or now - self.checked > 5:
            with self.lock:
                if root != self.root or now - self.checked > 5:
                    h = hashlib.sha1()
                    for m in sorted(root.glob("*/*/.foct-version")):
                        try:
                            h.update(m.relative_to(root).as_posix().encode() + b"\0" + m.read_bytes() + b"\0")
                        except OSError:
                            pass
                    self.root, self.checked, self.value = root, now, h.hexdigest()[:12]
        return self.value


GENERATION = RuntimeGeneration()


# ---------------------------------------------------------------- exam mode
# Every page the server sends gets web/assets/js/exam.js. It polls /__exam; while exam mode is
# on, the page blocks copy and paste and shows an exam watermark, and (when students sign in)
# sends their work here. Exam mode is switched on the server PC at /__exam/control and survives
# a server restart (server/exam-state.json). Submissions: submissions/<exam>/<student>/ (exam_mode.py).
sys.path.insert(0, str(Path(__file__).resolve().parent))
from exam_mode import EXAMPLE_DIRS, EXAMPLE_STUBS, ExamMode, server_list, UPLOAD_MAX  # noqa: E402
import similarity  # noqa: E402
import packages  # noqa: E402
import examples  # noqa: E402
import manual  # noqa: E402
import cloud  # noqa: E402
import cluster  # noqa: E402

EXAM_FILE = Path(__file__).resolve().parent / "exam-state.json"
EXAM_CONTROL = Path(__file__).resolve().parent / "exam-control.html"
EXAM_MERGE = Path(__file__).resolve().parent / "exam-merge.html"
EXAM_HELPER = Path(__file__).resolve().parent / "exam-helper.vbs"
# FoCT's changes to the third-party parts (the GPL and AGPL source offer), served by the lab itself.
SETUP_SCRIPT = ROOT / "tools" / "setup.py"
SUBMISSIONS = ROOT / "submissions"
# Exam mode (exam_mode.py) and merging the zips of several lab servers with the similarity check (similarity.py):
# uploads and results of each run in submissions/.merge/<job>/, the merged exam in submissions/<title> (merged)/.
# Both are made in main(), where --data may put this server's own data elsewhere (several servers on one PC).
EXAM = None
MERGE = None
MERGE_ZIP_MAX = 4 * 1024 ** 3
MERGE_BASE_MAX = 5 * 1024 ** 2
# Python packages a teacher adds while the labs run (packages.py): the page on the server PC, and the list
# itself, made in main() once the web folder is known (packages/ next to it).
PACKAGES_PAGE = Path(__file__).resolve().parent / "packages.html"
PACKAGES = None
# The IoT Lab's cloud (cloud.py): ThingSpeak-style channels and MQTT, kept in cloud/ next to the web folder.
CLOUD = None
# Examples a teacher adds to the labs with an AI's help (examples.py): the page on the server PC, and the list,
# made in main() (examples/ next to the web folder). Jupyter shows its notebooks in a folder of their own.
EXAMPLES_PAGE = Path(__file__).resolve().parent / "examples.html"
EXAMPLES = None
# Several lab servers working as one (cluster.py): the page on the server PC, and the cluster, made in main().
CLUSTER_PAGE = Path(__file__).resolve().parent / "cluster.html"
CLUSTER_FILE = Path(__file__).resolve().parent / "cluster.json"
CLUSTER = None
HOME_COOKIE = "foct_home"   # the lab server this browser was sent to (a full or a closing server sends it there again)
ARRIVE_MAX = 64 * 1024 * 1024   # a page's work carried to another lab server (cluster.js)
# What the lab's other servers fetch from this one (not PCs using it, so they do not count as PCs)
PEER_PATHS = {"/__packages/peer.json", "/__packages/ping", "/__examples/peer.json", "/__examples/ping"}
NB_ROOT = "/apps/notebook/api/contents/all.json"
NB_DIR = f"/apps/notebook/api/contents/{examples.NOTEBOOK_DIR}/all.json"
NB_OWN = "/apps/notebook/files/"             # the lab's own notebooks: Welcome.ipynb ...
NB_FILES = f"{NB_OWN}{examples.NOTEBOOK_DIR}/"
# cluster.js first: exam.js sends its requests through it (several lab servers, cluster.py)
EXAM_TAG = b'<script src="/assets/js/cluster.js"></script><script src="/assets/js/exam.js"></script>'
EXAM_TAG_VERSION = "x2"   # change with EXAM_TAG so browsers replace pages they cached with the old tag
HEAD_RE = re.compile(rb"<head(?:\s[^>]*)?>", re.I)
HTML_RE = re.compile(rb"<html(?:\s[^>]*)?>", re.I)
DOCTYPE_RE = re.compile(rb"\s*<!doctype[^>]*>", re.I)


def add_exam_tag(page):
    """Put the exam script first in <head>, so it is in place before the page's own scripts."""
    m = HEAD_RE.search(page, 0, 65536) or HTML_RE.search(page, 0, 65536) or DOCTYPE_RE.match(page)
    at = m.end() if m else 0
    return page[:at] + EXAM_TAG + page[at:]


# File lookups (resolving the path, stat, which compressed copy to send) are kept for a moment: when a
# whole lab opens a page together, hundreds of PCs ask for the same files within a second or two, and
# on Windows each lookup costs several system calls. Edited files still show within META_TTL seconds.
META_TTL = 2.0
_META = {}


def cached(key, compute):
    now = time.monotonic()
    hit = _META.get(key)
    if hit and hit[0] > now:
        return hit[1]
    value = compute()
    if len(_META) > 20000:
        _META.clear()
    _META[key] = (now + META_TTL, value)
    return value


def file_meta(target, want_br, want_gzip):
    """(stat, encoding, path to send, its size) for a static file; raises OSError when it is missing."""
    st = target.stat()
    for enc, ext, wanted in (("br", ".br", want_br), ("gzip", ".gz", want_gzip)):
        if not wanted:
            continue
        cand = target.with_name(target.name + ext)
        try:
            cs = cand.stat()
        except OSError:
            continue
        if not os.path.isdir(cand) and cs.st_mtime >= st.st_mtime - 1:     # a stale copy is never sent
            return st, enc, cand, cs.st_size
    return st, None, target, st.st_size


ST_COOKIE = "foct_st"     # the signed-in student's token, so the server knows which PC may use the labs


def student_cookie(token):
    return f"{ST_COOKIE}={token}; Path=/; Max-Age=86400; SameSite=Lax; HttpOnly"


NOT_IN_EXAM = """<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Not part of the exam</title>
<link rel="icon" type="image/png" href="/assets/brand/favicon-32.png"></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 'Segoe UI',Roboto,Arial,sans-serif;background:#f5f4fb;color:#1d1b33">
<div style="max-width:460px;padding:28px;background:#fff;border-radius:16px;border-top:6px solid #dc2626;box-shadow:0 12px 40px rgba(30,20,90,.15)">
<div style="font-size:12px;font-weight:700;letter-spacing:.08em;color:#dc2626">EXAM &middot; FOCT VIRTUAL LABS</div>
<h1 style="font-size:21px;margin:6px 0 8px">This lab is not part of the exam</h1>
<p style="margin:0 0 16px;color:#55527a">Your teacher has chosen which labs can be used during this exam.</p>
<a href="/" style="display:inline-block;background:#342e6c;color:#fff;text-decoration:none;font-weight:700;padding:10px 18px;border-radius:10px">Back to the labs</a>
</div></body></html>"""


class Stats:
    def __init__(self):
        self.lock = threading.Lock()
        self.started = time.time()
        self.requests = 0
        self.bytes = 0
        self.clients = {}
        self.window = []                       # [second, bytes sent] for the last 10 seconds

    def add(self, ip, nbytes, pc=True):
        """pc=False: a request from another lab server, which is not a PC using this one."""
        with self.lock:
            now = time.time()
            self.requests += 1
            self.bytes += nbytes
            if pc:
                self.clients[ip] = now
            sec = int(now)
            if self.window and self.window[-1][0] == sec:
                self.window[-1][1] += nbytes
            else:
                self.window.append([sec, nbytes])
                while self.window and self.window[0][0] < sec - 10:
                    self.window.pop(0)

    def load(self):
        """For the lab's other servers: the PCs using this one now (the server PC itself does not count) and the
        megabytes a second it sent over the last 10 seconds."""
        with self.lock:
            now = time.time()
            pcs = sum(1 for ip, t in self.clients.items() if now - t < cluster.ACTIVE_S and not ip.startswith("127.") and ip != "::1")
            sent = sum(b for s, b in self.window if s >= now - 10)
            return {"pcs": pcs, "mbps": round(sent / 10 / 1e6, 1)}

    def snapshot(self):
        with self.lock:
            now = time.time()
            active = sum(1 for t in self.clients.values() if now - t < 300)
            return {"requests": self.requests, "mb_sent": round(self.bytes / 1e6, 1),
                    "active_pcs_5min": active, "pcs_seen": len(self.clients),
                    "uptime_min": round((now - self.started) / 60, 1)}


STATS = Stats()


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "FoCT-Virtual-Labs/" + VERSION
    sys_version = ""
    timeout = 120
    web_root = DEFAULT_WEB
    verbose = False
    info = {}

    # ------------------------------------------------------------ routing
    peer_req = False                  # the request comes from another lab server (cluster.py), not from a PC

    def do_GET(self):
        self.handle_request(head=False)

    def do_HEAD(self):
        self.handle_request(head=True)

    def do_POST(self):
        path = urllib.parse.urlsplit(self.path).path
        self.peer_req = path in PEER_PATHS
        if path.startswith("/__cluster/"):
            return self.cluster_post(path)
        route = {"/__exam": self.exam_post, "/__exam/collect": self.exam_collect,
                 "/__exam/time": self.exam_time, "/__exam/message": self.exam_message,
                 "/__exam/lock": self.exam_lock, "/__exam/register": self.exam_register,
                 "/__exam/resume": self.exam_resume, "/__exam/resume-ip": self.exam_resume_ip,
                 "/__exam/upload": self.exam_upload, "/__exam/done": self.exam_done,
                 "/__exam/event": self.exam_event, "/__exam/ok": self.exam_ok,
                 "/__exam/agent/hello": self.agent_hello, "/__exam/agent/beat": self.agent_beat,
                 "/__exam/agent/bye": self.agent_bye, "/__exam/merge/add": self.merge_add,
                 "/__exam/merge/remove": self.merge_remove, "/__exam/merge/run": self.merge_run,
                 "/__packages/add": self.packages_add, "/__packages/upload": self.packages_upload,
                 "/__packages/remove": self.packages_remove, "/__packages/servers": self.packages_servers,
                 "/__packages/sync": self.packages_sync, "/__packages/ping": self.packages_ping,
                 "/__examples/prompt": self.examples_prompt, "/__examples/read": self.examples_read,
                 "/__examples/add": self.examples_add, "/__examples/rename": self.examples_rename,
                 "/__examples/remove": self.examples_remove, "/__examples/import": self.examples_import,
                 "/__examples/gemini": self.examples_gemini, "/__examples/gemini/models": self.examples_models,
                 "/__examples/generate": self.examples_generate, "/__examples/sync": self.examples_sync,
                 "/__examples/ping": self.examples_ping, "/__examples/manual": self.examples_manual,
                 "/__examples/manual/remove": self.examples_manual_remove, "/__examples/visibility": self.examples_visibility,
                 "/__examples/manual/examples": self.examples_manual_examples}.get(path)
        if route:
            return route()
        if path.startswith("/__cloud/"):
            return self.cloud_request(path, urllib.parse.urlsplit(self.path).query, False, post=True)
        self.deny()

    def deny(self):
        self.close_connection = True   # the request body is not read
        self.send_simple(405, "This server does not accept uploads. Your files stay on your computer.")

    do_PUT = do_DELETE = do_PATCH = deny

    def handle_request(self, head):
        url = urllib.parse.urlsplit(self.path)
        path = urllib.parse.unquote(url.path)
        self.peer_req = path in PEER_PATHS or path.startswith(("/__packages/wheel/", "/__cluster/peer/"))
        if path == "/__status":
            body = json.dumps(dict(self.info, **STATS.snapshot(), version=VERSION,
                                   secure=isinstance(self.connection, ssl.SSLSocket)), indent=1)
            return self.send_simple(200, body, "application/json; charset=utf-8", head=head)
        if path == "/exam-helper.vbs":
            return self.send_helper(head, url.query)
        if path == "/source/setup.py":
            try:
                text = SETUP_SCRIPT.read_text(encoding="utf-8")
            except OSError:
                return self.send_simple(404, "Not found", head=head, page=True)
            return self.send_simple(200, text, "text/plain; charset=utf-8", head=head)
        if path == "/__packages" or path.startswith("/__packages/"):
            return self.packages_get(path, head)
        if path == "/__examples" or path.startswith("/__examples/"):
            return self.examples_get(path, url.query, head)
        if path == "/__cloud" or path.startswith("/__cloud/"):
            return self.cloud_request(path, url.query, head)
        if path in (NB_ROOT, NB_DIR) or path.startswith(NB_OWN):
            if self.send_notebook_examples(path, url.query, head):
                return
        if path == "/__cluster" or path.startswith("/__cluster/"):
            return self.cluster_get(path, url.query, head)
        if path == "/__exam":
            token = self.headers.get("X-FoCT-Token")
            ip = self.client_address[0]
            you = EXAM.seen(token, ip)
            agent = EXAM.client_agent(ip, self.headers.get("X-FoCT-Kiosk", ""), self.is_loopback())
            more = {}
            pages = CLUSTER.for_pages() if CLUSTER else None
            if pages:                                   # the lab's other servers, for when this one stops answering
                more["cluster"] = pages
            if not you and not self.is_loopback():      # a page without a sign-in on a PC where a student works
                known = EXAM.known_for(ip)
                if known:
                    more["known"] = known
            body = json.dumps(dict(EXAM.public(), client=ip, now=time.time(), you=you, agent=agent,
                                   examples=EXAMPLES.policy_view(), **more))
            cookie = [("Set-Cookie", student_cookie(token))] if you and self.cookie(ST_COOKIE) != token else []
            return self.send_simple(200, body, "application/json; charset=utf-8", head=head, extra=cookie)
        if path.startswith("/__exam/"):
            if not self.is_local():
                return self.send_simple(403, "Exam mode can only be managed on the server PC.", head=head, page=True)
            if path == "/__exam/control":
                try:
                    page = EXAM_CONTROL.read_text(encoding="utf-8")
                except OSError:
                    return self.send_simple(404, "Not found", head=head, page=True)
                return self.send_simple(200, page, "text/html; charset=utf-8", head=head)
            if path == "/__exam/roster":
                return self.send_simple(200, json.dumps(EXAM.roster()), "application/json; charset=utf-8", head=head)
            if path == "/__exam/zip":
                return self.send_zip(head)
            if path.startswith("/__exam/merge"):
                return self.merge_get(path, url.query, head)
            return self.send_simple(404, "Not found", head=head, page=True)
        target = cached(("resolve", str(self.web_root), path), lambda: self.resolve(path))
        if target is None:
            return self.send_simple(404, "Not found", head=head, page=True)
        if cached(("isdir", str(target)), target.is_dir):
            if not path.endswith("/"):
                loc = path + "/" + (("?" + url.query) if url.query else "")
                self.send_response(301)
                self.send_header("Location", urllib.parse.quote(loc, safe="/?=&%:"))
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            target = target / "index.html"
            if not cached(("isfile", str(target)), target.is_file):
                return self.send_simple(404, "Not found", head=head, page=True)
        if not self.is_loopback():                    # the server PC itself is never held back
            page = MIME.get(target.suffix.lower(), "").startswith("text/html") and self.wants_page()
            if page and not head:
                elsewhere = self.balance(path, url.query)
                if elsewhere:
                    return self.send_elsewhere(*elsewhere)
            denied = EXAM.gate(self.student_token(), path, url.query, page, self.client_address[0],
                               self.headers.get("User-Agent", ""))
            if denied:
                if page:
                    return self.send_not_in_exam(head)
                return self.send_simple(denied[0], denied[1], head=head)
            stub = None
            if EXAM.active():                          # no examples during an exam (exam_mode.EXAMPLE_STUBS)
                stub = EXAM.example_file(cached(("rel", str(target)), lambda: self.real_rel(target)))
            else:                                      # the examples the teacher has hidden (builtin.py)
                pol = EXAMPLES.file_policy()
                if pol and EXAMPLES.builtin:
                    stub = EXAMPLES.builtin.serve(cached(("rel", str(target)), lambda: self.real_rel(target)), *pol)
            if stub:
                ctype = MIME.get(target.suffix.lower(), "text/plain; charset=utf-8") if stub[0] == 200 else "text/plain; charset=utf-8"
                return self.send_simple(stub[0], stub[1], ctype, head=head)
        self.send_file(target, path, head)

    def real_rel(self, target):
        """The file's path inside the web folder as the disk has it: letter case, Windows short names (PROGRA~1),
        trailing dots and the like resolved, so that no spelling of a name gets around exam_mode.example_file."""
        try:
            return Path(os.path.realpath(target)).relative_to(Path(os.path.realpath(self.web_root))).as_posix()
        except (OSError, ValueError):
            try:
                return target.relative_to(self.web_root).as_posix()
            except ValueError:
                return target.as_posix()

    def send_not_in_exam(self, head):
        page = add_exam_tag(NOT_IN_EXAM.encode("utf-8"))
        self.send_response(403)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(page)))
        self.send_header("Cache-Control", "no-store")
        self.common_headers("/")
        self.end_headers()
        if not head:
            self.wfile.write(page)
        self.count(len(page))

    def resolve(self, path):
        norm = posixpath.normpath(path)
        parts = [p for p in norm.split("/") if p and p not in (".", "..")]
        if any(p.startswith(".") and p not in (".well-known",) for p in parts):
            return None  # hide .foct-version, .git and friends
        target = self.web_root.joinpath(*parts)
        try:
            target.resolve().relative_to(self.web_root.resolve())
        except ValueError:
            return None
        return target if target.exists() else None

    # ------------------------------------------------------------ sending
    def count(self, nbytes):
        STATS.add(self.client_address[0], nbytes, pc=not self.peer_req)

    def student_token(self):
        """The signed-in student's token (the cookie the server set at sign-in, or the page's own header)."""
        return self.cookie(ST_COOKIE) or self.headers.get("X-FoCT-Token")

    def common_headers(self, path):
        self.send_header("X-Content-Type-Options", "nosniff")
        if not path.startswith(NOT_ISOLATED):
            # Lets the IDEs use SharedArrayBuffer (interactive input) when served over HTTPS.
            self.send_header("Cross-Origin-Opener-Policy", "same-origin")
            self.send_header("Cross-Origin-Embedder-Policy", "credentialless")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")

    def send_file(self, target, path, head):
        ctype = MIME.get(target.suffix.lower(), "application/octet-stream")
        encoding, send_path, page = None, target, None
        accept = self.headers.get("Accept-Encoding", "")
        try:
            if ctype.startswith("text/html") and self.wants_page():
                st = cached(("stat", str(target)), target.stat)
                # small, sent uncompressed, with the exam script added
                page = cached(("page", str(target), st.st_mtime, st.st_size), lambda: add_exam_tag(target.read_bytes()))
                size = len(page)
            else:
                want = ("br" in accept, "gzip" in accept)
                st, encoding, send_path, size = cached(("meta", str(target)) + want, lambda: file_meta(target, *want))
        except OSError:
            return self.send_simple(404, "Not found", head=head, page=True)

        variant = EXAM_TAG_VERSION if page is not None else (encoding or "id")
        etag = f'W/"{int(st.st_mtime)}-{st.st_size}-{variant}"'
        last_mod = email.utils.formatdate(st.st_mtime, usegmt=True)
        caching = self.caching_headers(path, ctype)
        if self.not_modified(etag, st.st_mtime):
            self.send_response(304)
            self.send_header("ETag", etag)
            for name, value in caching:
                self.send_header(name, value)
            self.common_headers(path)
            self.send_header("Content-Length", "0")
            self.end_headers()
            self.count(0)
            return

        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(size))
        self.send_header("Last-Modified", last_mod)
        self.send_header("ETag", etag)
        if encoding:
            self.send_header("Content-Encoding", encoding)
        for name, value in caching:
            self.send_header(name, value)
        if target.suffix.lower() in (".crt", ".cer"):
            self.send_header("Content-Disposition", f'attachment; filename="{target.name}"')
        self.common_headers(path)
        self.end_headers()
        sent = 0
        if not head and page is not None:
            try:
                self.wfile.write(page)
                sent = len(page)
            except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError, socket.timeout):
                self.close_connection = True
        elif not head:
            try:
                with open(send_path, "rb") as f:
                    while True:
                        chunk = f.read(256 * 1024)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        sent += len(chunk)
            except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError, socket.timeout):
                self.close_connection = True
        self.count(sent)

    def caching_headers(self, path, ctype):
        """Pages and FoCT's own files are revalidated on every visit (a cheap 304), so edits show
        at once. Third-party runtime files are kept by the browser for 30 days without asking,
        which spares the server thousands of requests when a whole lab opens Jupyter at once.
        They are tied to the runtime generation: every page sets it as a cookie, and the files
        are cached with "Vary: Cookie". After setup installs a new version the cookie changes,
        the cached copies stop matching, and browsers fetch the new files, never a mix.
        Examples (draw.io's templates, the circuit simulator's circuits) are always asked for:
        an exam, or the teacher, can take them away while a page is open."""
        gen = GENERATION.get(self.web_root)
        exam = EXAM.cache_key()
        if exam:              # during an exam every file is checked with the server, so its safeguards apply
            gen = f"{gen}.{exam}"
        if ctype.startswith("text/html"):
            return [("Cache-Control", "no-cache"), ("Vary", "Accept-Encoding, Sec-Fetch-Dest"),
                    ("Set-Cookie", f"{RT_COOKIE}={gen}; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly")]
        rel = path.lstrip("/").lower()
        example = rel in EXAMPLE_STUBS or rel.startswith(EXAMPLE_DIRS)
        if path.startswith(MANAGED) and path not in OWN_IN_MANAGED and not example:
            # Without the current cookie (first visit, cookies blocked) fall back to revalidating.
            keep = self.cookie(RT_COOKIE) == gen and not exam
            return [("Cache-Control", f"max-age={RT_MAX_AGE}" if keep else "no-cache"),
                    ("Vary", "Accept-Encoding, Cookie")]
        return [("Cache-Control", "no-cache"), ("Vary", "Accept-Encoding")]

    def wants_page(self):
        """True when the browser is opening the HTML as a page or frame (not reading it as data)."""
        dest = self.headers.get("Sec-Fetch-Dest")
        if dest:
            return dest in ("document", "iframe", "frame", "embed", "object")
        return "text/html" in self.headers.get("Accept", "")

    def is_local(self):
        """The request comes from the server PC itself."""
        ip = self.client_address[0]
        return ip.startswith("127.") or ip == "::1" or ip in (self.info.get("lan_ips") or [])

    def is_loopback(self):
        ip = self.client_address[0]
        return ip.startswith("127.") or ip == "::1"

    def admin_ok(self, what="Exam mode"):
        # Only the server PC may manage exam mode (and the Python packages). The custom header stops other
        # web pages (cross-site requests) from doing it through the administrator's browser.
        if (self.is_local() and self.headers.get("X-FoCT-Admin") == "1"
                and self.headers.get("Sec-Fetch-Site", "same-origin") in ("same-origin", "none")):
            return True
        self.close_connection = True
        self.send_simple(403, f"{what} can only be managed on the server PC.")
        return False

    def read_json(self, limit=4096):
        n = int(self.headers.get("Content-Length") or 0)
        if not 0 < n <= limit:
            raise ValueError("bad length")
        data = json.loads(self.rfile.read(n))
        if not isinstance(data, dict):
            raise ValueError("not an object")
        return data

    def reply_json(self, obj, code=200):
        self.send_simple(code, json.dumps(obj), "application/json; charset=utf-8")

    def refuse(self, code, msg):
        self.close_connection = True
        self.reply_json({"error": msg}, code)

    def exam_post(self):
        if not self.admin_ok():
            return
        try:
            data = self.read_json()
            if "on" not in data:
                raise ValueError
        except (ValueError, TypeError):
            return self.refuse(400, 'Send JSON like {"on": true, "title": "...", "register": true}.')
        try:
            state = EXAM.configure(bool(data["on"]), data.get("title"), data.get("register", True),
                                   data.get("labs"), bool(data.get("code")), data.get("allow", ""),
                                   int(data.get("minutes") or 0), data.get("opts"))
        except ValueError as e:
            return self.refuse(400, str(e) if str(e).startswith("Please") else f"Please check the list of exam PCs: {e}")
        title = f": {state['title']}" if state["on"] and state["title"] else ""
        print(f"{time.strftime('%H:%M')}  EXAM MODE {'ON' if state['on'] else 'OFF'}{title}", flush=True)
        self.reply_json(state)

    def exam_time(self):
        if not self.admin_ok():
            return
        try:
            data = self.read_json()
            self.reply_json(EXAM.add_time(int(data.get("add", 10))))
        except (ValueError, TypeError):
            self.refuse(400, "bad request")

    def exam_message(self):
        if not self.admin_ok():
            return
        try:
            self.reply_json({"message": EXAM.send_message(self.read_json().get("text"))})
        except (ValueError, TypeError):
            self.refuse(400, "bad request")

    def exam_lock(self):
        if not self.admin_ok():
            return
        try:
            data = self.read_json()
            found = EXAM.teacher_lock(str(data.get("folder", "")), bool(data.get("lock")))
        except (ValueError, TypeError):
            return self.refuse(400, "bad request")
        self.reply_json({"ok": found})

    def exam_event(self):
        try:
            data = self.read_json()
            r = EXAM.event(self.headers.get("X-FoCT-Token"), str(data.get("kind", "")), data.get("detail", ""),
                           int(data.get("count") or 1), float(data.get("secs") or 0))
        except (ValueError, TypeError):
            return self.refuse(400, "bad request")
        if r["new"]:
            print(f"{time.strftime('%H:%M')}  LOCKED: {r['who']} - {r['locked']['reason']}", flush=True)
        self.reply_json({"locked": r["locked"]})

    # ------------------------------------------------------------ exam helper (server/exam-helper.vbs on the PCs)
    def server_url(self):
        """The address a lab PC uses for this server (the LAN address when the page was opened on this PC)."""
        host = (self.headers.get("Host") or "").strip()
        name = host.rsplit(":", 1)[0].strip("[]").lower()
        if not host or name in ("localhost", "127.0.0.1", "::1") or name.startswith("127."):
            ips = self.info.get("lan_ips") or ["127.0.0.1"]
            return f"http://{ips[0]}:{self.info.get('http_port', 8080)}"
        scheme = "https" if isinstance(self.connection, ssl.SSLSocket) else "http"
        return f"{scheme}://{host}"

    def send_helper(self, head, query=""):
        try:
            text = EXAM_HELPER.read_text(encoding="utf-8")
        except OSError:
            return self.send_simple(404, "Not found", head=head, page=True)
        me = self.server_url()
        # Every lab server of the exam, this one first: if it stops, the helper moves its PC to the next.
        # The control page passes the servers the teacher typed (?servers=), so a helper downloaded
        # before the exam starts knows them too.
        others = EXAM.helper_servers()
        typed = (urllib.parse.parse_qs(query).get("servers") or [""])[0]
        if typed and self.is_local():
            try:
                others = server_list(typed)
            except ValueError as e:
                return self.send_simple(400, str(e), head=head, page=True)
        if CLUSTER and CLUSTER.active():                # the lab cluster's servers come without typing them
            others = list(dict.fromkeys(others + PACKAGES.others()))
        servers = " ".join([me] + [s for s in others if s.lower() != me.lower()])
        text = text.replace("__FOCT_SERVERS__", servers).replace("__FOCT_SERVER__", me)
        text = text.replace("\r\n", "\n").replace("\n", "\r\n")
        body = text.encode("ascii", "replace")
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Content-Disposition", 'attachment; filename="FoCT exam helper.vbs"')
        self.send_header("Cache-Control", "no-store")
        self.common_headers("/")
        self.end_headers()
        if not head:
            self.wfile.write(body)
        self.count(len(body))

    def helper_extra(self, settings):
        """What a helper also hears in a cluster: the lab's servers, whether this PC's exam page already works with
        this server (then the helper keeps the exam window it has), and where to go: to the server the PC's page
        moved to (its own server stopped, and the helper took the next one on its list), or, when this server hands
        its PCs to the others, to the one with the most room (the page goes there too)."""
        if not CLUSTER or not CLUSTER.active():
            return settings
        ip = self.client_address[0]
        servers = " ".join(dict.fromkeys(str(settings.get("servers") or "").split() + PACKAGES.others()))
        out = dict(settings, servers=servers, cluster=True, page=EXAM.page_here(ip))
        target = None
        where = EXAM.page_server(ip)
        if where and where != CLUSTER.id:
            url = CLUSTER.url_of(where)
            if url and url in CLUSTER.up():
                target = url
        if not target and CLUSTER.draining():
            target = CLUSTER.pick()
        if target:
            out["move"] = target
        return out

    def agent_hello(self):
        try:
            data = self.read_json()
            self.reply_json(self.helper_extra(dict(EXAM.agent_hello(self.client_address[0], data), ok=True)))
        except PermissionError as e:
            self.reply_json({"ok": False, "error": str(e)})
        except (ValueError, TypeError):
            self.refuse(400, "bad request")
        else:
            print(f"{time.strftime('%H:%M')}  exam helper started on {self.client_address[0]}", flush=True)

    def agent_beat(self):
        try:
            data = self.read_json(8192)
            self.reply_json(self.helper_extra(EXAM.agent_beat(str(data.get("token", "")), data.get("status") or {})))
        except (ValueError, TypeError, AttributeError):
            self.refuse(400, "bad request")

    def agent_bye(self):
        try:
            data = self.read_json()
            EXAM.agent_bye(str(data.get("token", "")), data.get("reason", ""))
        except (ValueError, TypeError):
            return self.refuse(400, "bad request")
        self.reply_json({"ok": True})

    def exam_ok(self):
        if int(self.headers.get("Content-Length") or 0):
            self.rfile.read(min(int(self.headers["Content-Length"]), 4096))
        self.reply_json({"locked": EXAM.ok(self.headers.get("X-FoCT-Token"))})

    def exam_collect(self):
        if not self.admin_ok():
            return
        if int(self.headers.get("Content-Length") or 0):
            self.rfile.read(min(int(self.headers["Content-Length"]), 4096))
        self.reply_json(EXAM.collect())

    def exam_register(self):
        try:
            data = self.read_json()
            token, rec, restore = EXAM.register(data.get("exam"), data.get("name"), data.get("enrolment"), data.get("code"),
                                                self.client_address[0], data.get("kiosk", ""), self.headers.get("User-Agent", ""))
        except PermissionError as e:
            return self.refuse(409, str(e))
        except (ValueError, TypeError) as e:
            return self.refuse(400, str(e) if str(e) and " " in str(e) else "Please check your name and enrolment number.")
        print(f"{time.strftime('%H:%M')}  signed in: {rec['name']} ({rec['enrolment']}) from {self.client_address[0]}", flush=True)
        EXAM.replicate_record(token)                # the lab's other servers know the student before the page goes on
        body = json.dumps({"token": token, "name": rec["name"], "enrolment": rec["enrolment"], "folder": rec["folder"],
                           "restore": restore, "sig": EXAM.sign_for(token, rec)})
        self.send_simple(200, body, "application/json; charset=utf-8", extra=[("Set-Cookie", student_cookie(token))])

    def exam_resume(self):
        """A signed-in page of another lab server of this exam carries on with this one (no new sign-in)."""
        try:
            data = self.read_json(8192)
            token = str(self.headers.get("X-FoCT-Token") or data.get("token") or "")
            rec, restore = EXAM.resume(data.get("exam"), token, data.get("name"), data.get("enrolment"), data.get("folder"),
                                       data.get("sig"), self.client_address[0], str(data.get("from") or ""), bool(data.get("restore")))
        except PermissionError as e:
            return self.refuse(409, str(e))
        except (ValueError, TypeError) as e:
            return self.refuse(400, str(e) or "bad request")
        print(f"{time.strftime('%H:%M')}  carries on here: {rec['name']} ({rec['enrolment']}) from {self.client_address[0]}", flush=True)
        EXAM.replicate_record(token)
        body = json.dumps({"ok": True, "name": rec["name"], "enrolment": rec["enrolment"], "folder": rec["folder"],
                           "restore": restore, "sig": EXAM.sign_for(token, rec)})
        self.send_simple(200, body, "application/json; charset=utf-8", extra=[("Set-Cookie", student_cookie(token))])

    def exam_resume_ip(self):
        """A page without a sign-in carries on as the student who last worked on this PC ("Continue as ...")."""
        try:
            data = self.read_json()
            token, rec, restore = EXAM.resume_ip(data.get("exam"), self.client_address[0], data.get("kiosk", ""))
        except PermissionError as e:
            return self.refuse(409, str(e))
        except (ValueError, TypeError):
            return self.refuse(400, "bad request")
        print(f"{time.strftime('%H:%M')}  carries on in a new window: {rec['name']} ({rec['enrolment']}) on {self.client_address[0]}", flush=True)
        EXAM.replicate_record(token)
        body = json.dumps({"token": token, "name": rec["name"], "enrolment": rec["enrolment"], "folder": rec["folder"],
                           "restore": restore, "sig": EXAM.sign_for(token, rec)})
        self.send_simple(200, body, "application/json; charset=utf-8", extra=[("Set-Cookie", student_cookie(token))])

    def exam_upload(self):
        token = self.headers.get("X-FoCT-Token")
        try:
            length = int(self.headers.get("Content-Length") or -1)
            rel = EXAM.upload(token, urllib.parse.unquote(self.headers.get("X-FoCT-Path", "")), length, self.rfile)
        except PermissionError as e:
            if e.errno:                              # from Windows, not from the exam: the student stays signed in
                return self.refuse(503, "The file could not be stored now. It is sent again in a minute.")
            return self.refuse(403, str(e))
        except (ValueError, OSError) as e:
            return self.refuse(400, str(e) or "Upload failed.")
        copies = EXAM.replicate_file(token, rel)      # kept on another lab server too before the page hears "sent"
        self.count(0)
        self.reply_json({"ok": True, "path": rel, "copies": 1 + copies})

    def exam_done(self):
        try:
            data = self.read_json()
            EXAM.done(self.headers.get("X-FoCT-Token"), int(data.get("collect", 0)))
        except (ValueError, TypeError):
            return self.refuse(400, "bad request")
        self.reply_json({"ok": True})

    def server_info(self):
        """This lab server, as written into its submissions zip (for merging zips from several servers)."""
        return {"name": self.info.get("hostname") or "", "address": self.server_url(), "version": VERSION}

    def send_zip(self, head):
        EXAM.sync_now()                                # in a cluster: everything the other servers have first
        try:
            f, size, name = EXAM.zip_file(self.server_info())
        except FileNotFoundError as e:
            return self.send_simple(404, str(e), head=head, page=True)
        with f:
            ascii_name = name.encode("ascii", "replace").decode().replace("?", "_").replace('"', "'")
            self.send_response(200)
            self.send_header("Content-Type", "application/zip")
            self.send_header("Content-Length", str(size))
            self.send_header("Content-Disposition", f"attachment; filename=\"{ascii_name}\"; "
                                                    f"filename*=UTF-8''{urllib.parse.quote(name)}")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            if not head:
                try:
                    while chunk := f.read(256 * 1024):
                        self.wfile.write(chunk)
                except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError, socket.timeout):
                    self.close_connection = True
        print(f"{time.strftime('%H:%M')}  submissions downloaded: {name} ({size // 1024} KB)", flush=True)

    # ------------------------------------------------------------ merging several servers' zips, similarity check
    def merge_get(self, path, query, head):
        if path == "/__exam/merge":
            try:
                page = EXAM_MERGE.read_text(encoding="utf-8")
            except OSError:
                return self.send_simple(404, "Not found", head=head, page=True)
            return self.send_simple(200, page, "text/html; charset=utf-8", head=head)
        job = (urllib.parse.parse_qs(query).get("job") or [""])[0]
        try:
            if path == "/__exam/merge/status":
                return self.send_simple(200, json.dumps(MERGE.status(job)), "application/json; charset=utf-8", head=head)
            if path in ("/__exam/merge/report", "/__exam/merge/zip"):
                target, name = MERGE.result_file(job, "report" if path.endswith("report") else "zip")
                if path.endswith("report"):
                    return self.send_path(target, "text/html; charset=utf-8", None, head)
                return self.send_path(target, "application/zip", name, head)
        except (ValueError, FileNotFoundError, OSError):
            return self.send_simple(404, "This merge is not there any more. Run it again.", head=head, page=True)
        return self.send_simple(404, "Not found", head=head, page=True)

    def send_path(self, target, ctype, download_name, head):
        size = target.stat().st_size
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(size))
        if download_name:
            ascii_name = download_name.encode("ascii", "replace").decode().replace("?", "_").replace('"', "'")
            self.send_header("Content-Disposition", f"attachment; filename=\"{ascii_name}\"; "
                                                    f"filename*=UTF-8''{urllib.parse.quote(download_name)}")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if head:
            return
        try:
            with open(target, "rb") as f:
                while chunk := f.read(256 * 1024):
                    self.wfile.write(chunk)
        except (ConnectionResetError, BrokenPipeError, ConnectionAbortedError, socket.timeout):
            self.close_connection = True

    def merge_add(self):
        """One submissions zip from a lab server (X-FoCT-Kind: zip), or a file the teacher gave the students
        (X-FoCT-Kind: base), in the request body."""
        if not self.admin_ok():
            return
        kind = self.headers.get("X-FoCT-Kind", "zip")
        try:
            length = int(self.headers.get("Content-Length") or -1)
            job, info = MERGE.add(self.headers.get("X-FoCT-Job", ""), kind,
                                  urllib.parse.unquote(self.headers.get("X-FoCT-Name", "")), length, self.rfile,
                                  MERGE_ZIP_MAX if kind == "zip" else MERGE_BASE_MAX)
        except (ValueError, OSError) as e:
            return self.refuse(400, str(e) or "Upload failed.")
        self.reply_json({"job": job, "file": info})

    def merge_remove(self):
        if not self.admin_ok():
            return
        try:
            data = self.read_json()
            MERGE.remove(str(data.get("job", "")), str(data.get("kind", "zip")), str(data.get("name", "")))
        except (ValueError, TypeError):
            return self.refuse(400, "bad request")
        self.reply_json({"ok": True})

    def merge_run(self):
        """Start merging: the uploaded zips, and this server's own exam if asked for."""
        if not self.admin_ok():
            return
        try:
            data = self.read_json()
            job = str(data.get("job") or "")
            try:
                MERGE.status(job)
            except ValueError:
                job = MERGE.new()
            local = None
            if data.get("local"):
                f, size, name = EXAM.zip_file(self.server_info())
                local = SUBMISSIONS / ".merge" / job / "local" / name
                local.parent.mkdir(parents=True, exist_ok=True)
                with f, open(local, "wb") as out:
                    while chunk := f.read(1 << 20):
                        out.write(chunk)
            share = min(0.9, max(0.05, float(data.get("share") or similarity.COMMON_SHARE * 100) / 100))
            MERGE.start(job, str(data.get("title") or "")[:120], share, bool(data.get("check", True)), local)
        except FileNotFoundError as e:
            return self.refuse(400, str(e))
        except (ValueError, TypeError, OSError) as e:
            return self.refuse(400, str(e) or "bad request")
        print(f"{time.strftime('%H:%M')}  merging submissions (job {job})", flush=True)
        self.reply_json({"job": job})

    # ------------------------------------------------------------ several lab servers working as one (cluster.py)
    def balance(self, path, query):
        """For a page a PC opens: (the server to send it to, whether to remember it) when it should not stay here,
        else None. A browser that was sent elsewhere before goes there again; while this server hands its PCs to the
        others every PC goes; when it is full, a browser that has not used it before goes to the one with most room.
        Pages opened by the exam helper, and pages a server sent here, stay."""
        if not CLUSTER or not CLUSTER.active() or path.startswith("/__"):
            return None
        q = urllib.parse.parse_qs(query)
        if "foctk" in q or "foctlb" in q:
            return None
        home = self.cookie(HOME_COOKIE)
        if home:
            home = urllib.parse.unquote(home)
            if home in CLUSTER.up() and not (CLUSTER.peers.get(home) or {}).get("drain"):
                return home, False
        if CLUSTER.draining():
            target = CLUSTER.pick()
            return (target, True) if target else None
        if CLUSTER.cfg["balance"] and CLUSTER.full() and not self.cookie(RT_COOKIE):
            target = CLUSTER.pick()
            return (target, True) if target else None
        return None

    def send_elsewhere(self, target, remember):
        sep = "&" if urllib.parse.urlsplit(self.path).query else "?"
        loc = target + self.path + sep + "foctlb=1"
        self.send_response(302)
        self.send_header("Location", loc)
        self.send_header("Cache-Control", "no-store")
        if remember:
            self.send_header("Set-Cookie", f"{HOME_COOKIE}={urllib.parse.quote(target, safe='')}; Path=/; "
                                           f"Max-Age={30 * 86400}; SameSite=Lax; HttpOnly")
        self.send_header("Content-Length", "0")
        self.end_headers()
        self.count(0)

    def peer_body(self, limit):
        n = int(self.headers.get("Content-Length") or 0)
        if not 0 <= n <= limit:
            raise ValueError("too large")
        return self.rfile.read(n) if n else b""

    def peer_check(self, method, body=b""):
        """The id of the lab server that signed this request, or None (then it has been answered with 403)."""
        self.peer_req = True
        sender = CLUSTER.verify(self.headers.get(cluster.HEADER), method, self.path, body) if CLUSTER else None
        if not sender:
            self.close_connection = True
            self.send_simple(403, "Not a server of this lab cluster (check the cluster key on both servers).")
        return sender

    def cluster_get(self, path, query, head):
        if path.startswith("/__cluster/peer/"):
            if not self.peer_check("GET"):
                return
            jtype = "application/json; charset=utf-8"
            if path == "/__cluster/peer/status":
                return self.send_simple(200, json.dumps(CLUSTER.status()), jtype, head=head)
            if path == "/__cluster/peer/exam/digest":
                return self.send_simple(200, json.dumps(EXAM.digest()), jtype, head=head)
            if path == "/__cluster/peer/exam/file":
                q = {k: v[-1] for k, v in urllib.parse.parse_qs(query).items()}
                hit = EXAM.file_for(q.get("exam"), q.get("t", ""), q.get("rel", ""))
                if not hit or not hit[0].is_file():
                    return self.send_simple(404, "Not found", head=head)
                data = hit[0].read_bytes()
                return self.send_simple(200, "", "application/octet-stream", head=head,
                                        extra=[("X-FoCT-Time", repr(hit[1]))], raw=data)
            if path == "/__cluster/peer/cloud":
                return self.send_simple(200, json.dumps(CLOUD.peer_state()), jtype, head=head)
            return self.send_simple(404, "Not found", head=head)
        if not self.is_local():
            return self.send_simple(403, "The lab's servers can only be managed on a server PC.", head=head, page=True)
        if path == "/__cluster":
            try:
                page = CLUSTER_PAGE.read_text(encoding="utf-8")
            except OSError:
                return self.send_simple(404, "Not found", head=head, page=True)
            return self.send_simple(200, page, "text/html; charset=utf-8", head=head)
        if path == "/__cluster/status":
            view = dict(CLUSTER.view(), servers_typed=CLUSTER.others())
            return self.send_simple(200, json.dumps(view), "application/json; charset=utf-8", head=head)
        return self.send_simple(404, "Not found", head=head, page=True)

    def cluster_post(self, path):
        if path == "/__cluster/arrive":
            return self.cluster_arrive()
        if path.startswith("/__cluster/peer/"):
            try:
                body = self.peer_body(UPLOAD_MAX + 65536)
            except ValueError:
                self.close_connection = True
                return self.refuse(413, "too large")
            sender = self.peer_check("POST", body)
            if not sender:
                return
            try:
                if path == "/__cluster/peer/exam":
                    EXAM.apply_peer(json.loads(body), sender)
                    return self.reply_json({"ok": True})
                if path == "/__cluster/peer/exam/records":
                    data = json.loads(body)
                    return self.reply_json({"records": EXAM.records_for(data.get("exam"), list(data.get("tokens") or []))})
                if path == "/__cluster/peer/exam/file":
                    ident = json.loads(urllib.parse.unquote(self.headers.get("X-FoCT-Ident", "") or "null"))
                    took = EXAM.put_file(self.headers.get("X-FoCT-Exam"), self.headers.get("X-FoCT-Student", ""),
                                         urllib.parse.unquote(self.headers.get("X-FoCT-Path", "")),
                                         float(self.headers.get("X-FoCT-Time") or 0), body, ident)
                    return self.reply_json({"ok": True, "took": took})
                if path == "/__cluster/peer/cloud":
                    return self.reply_json(CLOUD.apply_peer(json.loads(body), sender))
                if path == "/__cluster/peer/cloud/op":
                    return self.reply_json(CLOUD.leader_op(json.loads(body)))
            except PermissionError as e:
                return self.refuse(409, str(e))
            except (ValueError, TypeError, KeyError, AttributeError) as e:
                return self.refuse(400, str(e) or "bad request")
            return self.refuse(404, "Not found")
        if not self.admin_ok("The lab's servers"):
            return
        try:
            data = self.read_json(16384)
            if path == "/__cluster/settings":
                if "servers" in data:
                    PACKAGES.set_servers(server_list(data.get("servers", "")))
                CLUSTER.set_settings(data.get("max_pcs"), data.get("balance"))
                CLUSTER._wake.set()
            elif path == "/__cluster/key":
                CLUSTER.set_key(cluster.new_key() if data.get("new") else data.get("key", ""))
                print(f"{time.strftime('%H:%M')}  lab cluster key {'made' if data.get('new') else 'set'} "
                      f"(fingerprint {CLUSTER.fingerprint()})", flush=True)
            elif path == "/__cluster/drain":
                CLUSTER.set_drain(bool(data.get("on")))
                print(f"{time.strftime('%H:%M')}  {'handing this server' + chr(39) + 's PCs to the others' if data.get('on') else 'taking PCs again'}",
                      flush=True)
            else:
                return self.refuse(404, "Not found")
        except ValueError as e:
            return self.refuse(400, str(e) if str(e).startswith("Please") else "bad request")
        except TypeError:
            return self.refuse(400, "bad request")
        self.reply_json(dict(CLUSTER.view(), servers_typed=CLUSTER.others()))

    def cluster_arrive(self):
        """A page of another lab server moves here with its work (cluster.js): its form brings the drafts, notebooks
        and databases this browser kept for that server's address, and this page puts them into this address's
        storage and opens the same lab. Nothing is stored on the server."""
        origin = self.headers.get("Origin", "")
        if not CLUSTER or not CLUSTER.active() or not CLUSTER.member_origin(origin):
            self.close_connection = True
            return self.send_simple(403, "Only the lab's own servers can move a page here.", page=True)
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if not 0 < n <= ARRIVE_MAX:
                raise ValueError("too large")
            form = urllib.parse.parse_qs(self.rfile.read(n).decode("utf-8"), keep_blank_values=True)
            payload = json.loads((form.get("data") or ["{}"])[-1])
            if not isinstance(payload, dict):
                raise ValueError("not an object")
            to = (form.get("to") or ["/"])[-1]
            if not to.startswith("/") or to.startswith("//"):
                to = "/"
        except (ValueError, UnicodeDecodeError):
            self.close_connection = True
            return self.send_simple(400, "The work could not be brought here.", page=True)
        cookie = self.arriving_student(payload.get("ls"), origin)
        data = json.dumps(payload, separators=(",", ":")).replace("<", "\\u003c")
        page = ("<!doctype html><html lang=en><head><meta charset=utf-8><title>Moving to this lab server</title>"
                "<meta name=viewport content='width=device-width, initial-scale=1'>"
                "<link rel=icon type=image/png href=/assets/brand/favicon-32.png>"
                "<script src=/assets/js/cluster.js></script></head>"
                "<body style=\"margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 'Segoe UI',Roboto,Arial,sans-serif;"
                "background:#f5f4fb;color:#1d1b33\"><p id=m>Bringing your work to this lab server&hellip;</p>"
                f"<script type=application/json id=d>{data}</script>"
                f"<script>window.__foctArrive(JSON.parse(document.getElementById('d').textContent), {json.dumps(to)});</script>"
                "</body></html>")
        self.send_simple(200, page, "text/html; charset=utf-8", extra=cookie)
        print(f"{time.strftime('%H:%M')}  a page moved here from {origin} with its work ({n // 1024} KB)", flush=True)

    def arriving_student(self, stored, origin):
        """In an exam: the student whose page moves here carries on here without signing in again (the sign-in it
        brings is one this lab cluster made). Returns the cookie that lets this PC have the exam's labs."""
        exam = EXAM.public()
        raw = (stored or {}).get(f"foct.exam.me.{exam['id']}") if exam["on"] and exam["register"] else None
        if not isinstance(raw, str):
            return []
        try:
            me = json.loads(raw)
            token = str(me.get("token") or "")
            rec, _ = EXAM.resume(exam["id"], token, me.get("name"), me.get("enrolment"), me.get("folder"), me.get("sig"),
                                 self.client_address[0], origin)
        except (ValueError, TypeError, AttributeError, PermissionError):
            return []                                  # the page asks the student to sign in here
        EXAM.replicate_record(token)
        print(f"{time.strftime('%H:%M')}  carries on here: {rec['name']} ({rec['enrolment']}), moved from {origin}", flush=True)
        return [("Set-Cookie", student_cookie(token))]

    # ------------------------------------------------------------ the IoT Lab's cloud
    def cloud_request(self, path, query, head, post=False):
        """Channels (ThingSpeak's URLs under /__cloud) and MQTT over HTTP. Every PC may use them; in an exam, only
        when the exam has the IoT Lab."""
        if not self.is_loopback():
            denied = EXAM.gate(self.student_token(), path, query, False, self.client_address[0], self.headers.get("User-Agent", ""))
            if denied:
                return self.send_simple(denied[0], denied[1], head=head)
        q = {k: v[-1] for k, v in urllib.parse.parse_qs(query, keep_blank_values=True).items()}
        body = {}
        if post:
            n = int(self.headers.get("Content-Length") or 0)
            if n > 256 * 1024:
                self.close_connection = True
                return self.reply_json({"error": "too large"}, 413)
            raw = self.rfile.read(n) if n else b""
            ctype = self.headers.get("Content-Type", "")
            try:
                if "json" in ctype:
                    body = json.loads(raw or b"{}")
                elif raw:
                    body = {k: v[-1] for k, v in urllib.parse.parse_qs(raw.decode("utf-8", "replace"), keep_blank_values=True).items()}
            except ValueError:
                return self.reply_json({"error": "bad request"}, 400)
            if not isinstance(body, dict):
                body = {}
        args = {**q, **body}
        jtype = "application/json; charset=utf-8"
        cors = [("Access-Control-Allow-Origin", "*")]           # real boards' web pages and tools may read it
        rest = path[len("/__cloud"):].rstrip("/") or "/"
        m = None
        try:
            if rest in ("/update", "/update.json"):
                fields = {k: v for k, v in args.items() if k.startswith("field")}
                n = CLOUD.update(args.get("api_key") or args.get("key") or self.headers.get("X-THINGSPEAKAPIKEY", ""), fields, args.get("status"))
                if rest.endswith(".json"):
                    return self.send_simple(200, json.dumps({"entry_id": n} if n else 0), jtype, head=head, extra=cors)
                return self.send_simple(200, str(n), "text/plain; charset=utf-8", head=head, extra=cors)
            if rest == "/status":
                hosts = [*self.info.get("lan_ips", []), str(self.info.get("hostname", "")).lower(), "localhost", "127.0.0.1"]
                return self.send_simple(200, json.dumps(dict(CLOUD.status(), hosts=hosts)), jtype, head=head, extra=cors)
            if rest == "/channels" and post:
                return self.reply_json(CLOUD.create(args.get("name"), args.get("fields") if isinstance(args.get("fields"), list) else str(args.get("fields") or "").split(","), args.get("owner", "")))
            if rest in ("/channels", "/channels.json"):
                return self.send_simple(200, json.dumps(CLOUD.list_channels()), jtype, head=head, extra=cors)
            m = re.match(r"^/channels/(\d+)(?:\.json)?$", rest)
            if m:
                feed = CLOUD.feeds_of(int(m.group(1)), 1)
                return self.send_simple(200 if feed else 404, json.dumps(feed["channel"] if feed else -1), jtype, head=head, extra=cors)
            m = re.match(r"^/channels/(\d+)/(clear|delete)$", rest)
            if m and post:
                ok = CLOUD.clear(int(m.group(1)), args.get("api_key", ""), delete=m.group(2) == "delete")
                return self.reply_json({"ok": ok}, 200 if ok else 403)
            m = re.match(r"^/channels/(\d+)/feeds(?:\.json)?$", rest)
            if m:
                feed = CLOUD.feeds_of(int(m.group(1)), args.get("results", 100))
                return self.send_simple(200 if feed else 404, json.dumps(feed if feed else -1), jtype, head=head, extra=cors)
            m = re.match(r"^/channels/(\d+)/fields/(\d)(?:\.json)?$", rest)
            if m:
                feed = CLOUD.feeds_of(int(m.group(1)), args.get("results", 100), int(m.group(2)))
                return self.send_simple(200 if feed else 404, json.dumps(feed if feed else -1), jtype, head=head, extra=cors)
            m = re.match(r"^/channels/(\d+)/fields/(\d)/last(\.txt|\.json)?$", rest)
            if m:
                e = CLOUD.last(int(m.group(1)), int(m.group(2)))
                if e is None:
                    return self.send_simple(404, "-1", head=head, extra=cors)
                if m.group(3) == ".json":
                    return self.send_simple(200, json.dumps(e), jtype, head=head, extra=cors)
                return self.send_simple(200, str(e.get(f"field{m.group(2)}", "") or ""), "text/plain; charset=utf-8", head=head, extra=cors)
            m = re.match(r"^/channels/(\d+)/feeds/last(\.json|\.txt)?$", rest)
            if m:
                e = CLOUD.last(int(m.group(1)))
                return self.send_simple(200 if e is not None else 404, json.dumps(e if e is not None else -1), jtype, head=head, extra=cors)
            if rest == "/mqtt/publish" and post:
                seq = CLOUD.publish(str(args.get("topic", "")), args.get("payload", ""), str(args.get("retain", "")).lower() in ("1", "true", "yes"), origin=self.client_address[0])
                return self.reply_json({"seq": seq})
            if rest == "/mqtt/poll":
                topics = [t for t in str(args.get("topics", "#")).split(",") if t]
                return self.send_simple(200, json.dumps(CLOUD.poll(topics, int(args.get("since", 0) or 0), float(args.get("wait", 20) or 0))), jtype, head=head, extra=cors)
            if rest == "/mqtt/topics":
                return self.send_simple(200, json.dumps(CLOUD.topics()), jtype, head=head, extra=cors)
        except ValueError as e:
            return self.reply_json({"error": str(e)}, 400)
        return self.send_simple(404, "Not found", head=head)

    # ------------------------------------------------------------ Python packages added while the labs run
    def packages_get(self, path, head):
        if path == "/__packages/peer.json":                 # read by the lab's other servers
            return self.send_simple(200, PACKAGES.peer_json(), "application/json; charset=utf-8", head=head)
        if path.startswith("/__packages/wheel/"):
            target = PACKAGES.wheel_path(path[len("/__packages/wheel/"):])
            if target is None:
                return self.send_simple(404, "Not found", head=head)
            return self.send_path(target, "application/zip", None, head)
        if not self.is_local():
            return self.send_simple(403, "Python packages can only be managed on the server PC.", head=head, page=True)
        if path == "/__packages":
            try:
                page = PACKAGES_PAGE.read_text(encoding="utf-8")
            except OSError:
                return self.send_simple(404, "Not found", head=head, page=True)
            return self.send_simple(200, page, "text/html; charset=utf-8", head=head)
        if path == "/__packages/status":
            return self.send_simple(200, json.dumps(PACKAGES.view()), "application/json; charset=utf-8", head=head)
        return self.send_simple(404, "Not found", head=head, page=True)

    def packages_add(self):
        """Add packages by name from PyPI ({"name": "faker pyjokes"}), or the .whl files sent before ({"files": [...]})."""
        if not self.admin_ok("Python packages"):
            return
        try:
            data = self.read_json(16384)
            if data.get("files"):
                what = [str(f) for f in data["files"]][:50]
                PACKAGES.start("wheels", what)
            else:
                what = packages.parse_request(data.get("name"))
                if not what:
                    return self.refuse(400, "Type the name of a package, the one used with pip install.")
                PACKAGES.start("pypi", what)
        except packages.Problem as e:
            return self.refuse(409, str(e))
        except (ValueError, TypeError):
            return self.refuse(400, "bad request")
        print(f"{time.strftime('%H:%M')}  adding Python packages: {', '.join(what)}", flush=True)
        self.reply_json({"ok": True})

    def packages_upload(self):
        """One .whl file in the request body (X-FoCT-Name: its file name)."""
        if not self.admin_ok("Python packages"):
            return
        try:
            name = PACKAGES.stage_upload(urllib.parse.unquote(self.headers.get("X-FoCT-Name", "")),
                                         int(self.headers.get("Content-Length") or -1), self.rfile)
        except packages.Problem as e:
            return self.refuse(400, str(e))
        except (ValueError, OSError):
            return self.refuse(400, "The file did not arrive; try again.")
        self.reply_json({"file": name})

    def packages_remove(self):
        if not self.admin_ok("Python packages"):
            return
        try:
            project = PACKAGES.remove(str(self.read_json().get("key", "")))
        except packages.Problem as e:
            return self.refuse(400, str(e))
        except (ValueError, TypeError, OSError):
            return self.refuse(400, "bad request")
        print(f"{time.strftime('%H:%M')}  Python package removed: {project}", flush=True)
        self.reply_json({"ok": True})

    def packages_servers(self):
        """The lab's other servers, which share their packages with this one."""
        if not self.admin_ok("Python packages"):
            return
        try:
            servers = server_list(self.read_json().get("servers", ""))
        except (ValueError, TypeError) as e:
            return self.refuse(400, str(e) if str(e).startswith("Please") else "bad request")
        PACKAGES.set_servers(servers)
        self.reply_json(PACKAGES.view())

    def packages_sync(self):
        if not self.admin_ok("Python packages"):
            return
        PACKAGES.wake()
        self.reply_json({"ok": True})

    def packages_ping(self):
        """Another lab server says its packages changed. It only makes this server look at the servers it lists."""
        self.close_connection = True                       # the (empty) body is not read
        PACKAGES.ping()
        self.reply_json({"ok": True})

    # ------------------------------------------------------------ examples a teacher adds (examples.py)
    def no_examples_here(self):
        """True for a student's PC during an exam: it gets no examples at all."""
        return EXAM.active() and not self.is_loopback()

    def examples_get(self, path, query, head):
        m = re.fullmatch(r"/__examples/lab/([a-z0-9]+)\.json", path)      # digits too: i8086
        if m:                                              # what a lab lists under "From your teacher"
            lab = m.group(1)
            if lab not in examples.LABS:
                return self.send_simple(404, "Not found", head=head)
            rows = [] if self.no_examples_here() else EXAMPLES.for_lab(lab, students=not self.is_loopback())
            return self.send_simple(200, json.dumps({"examples": rows, "exam": self.no_examples_here()}, ensure_ascii=False),
                                    "application/json; charset=utf-8", head=head)
        if path == "/__examples/peer.json":                # read by the lab's other servers
            return self.send_simple(200, EXAMPLES.peer_json(exam=EXAM.active()), "application/json; charset=utf-8", head=head)
        if not self.is_local():
            return self.send_simple(403, "Examples can only be managed on the server PC.", head=head, page=True)
        if path == "/__examples":
            try:
                page = EXAMPLES_PAGE.read_text(encoding="utf-8")
            except OSError:
                return self.send_simple(404, "Not found", head=head, page=True)
            return self.send_simple(200, page, "text/html; charset=utf-8", head=head)
        if path == "/__examples/status":
            return self.send_simple(200, json.dumps(dict(EXAMPLES.view(), exam=EXAM.active()), ensure_ascii=False),
                                    "application/json; charset=utf-8", head=head)
        if path == "/__examples/job":
            job = EXAMPLES.job((urllib.parse.parse_qs(query).get("id") or [""])[0])
            if not job:
                return self.send_simple(404, json.dumps({"error": "That request is no longer known."}),
                                        "application/json; charset=utf-8", head=head)
            return self.send_simple(200, json.dumps(job, ensure_ascii=False), "application/json; charset=utf-8", head=head)
        if path == "/__examples/manual":
            try:
                body = json.dumps(EXAMPLES.manual((urllib.parse.parse_qs(query).get("id") or [""])[0]), ensure_ascii=False)
            except examples.Problem as e:
                return self.send_simple(404, json.dumps({"error": str(e)}), "application/json; charset=utf-8", head=head)
            return self.send_simple(200, body, "application/json; charset=utf-8", head=head)
        if path == "/__examples/export":
            body = EXAMPLES.export()
            stamp = time.strftime("%Y-%m-%d")
            return self.send_simple(200, body, "application/json; charset=utf-8", head=head,
                                    extra=[("Content-Disposition", f'attachment; filename="FoCT examples {stamp}.json"')])
        return self.send_simple(404, "Not found", head=head, page=True)

    def examples_request(self, limit=64 * 1024):
        """The JSON the examples page sent, or None after refusing the request."""
        if not self.admin_ok("Examples"):
            return None
        try:
            return self.read_json(limit)
        except (ValueError, TypeError):
            self.refuse(400, "bad request")
            return None

    def examples_reply(self, fn, *args):
        try:
            return self.reply_json(fn(*args))
        except examples.Problem as e:
            return self.refuse(400, str(e))
        except examples.GeminiError as e:
            return self.refuse(502, str(e))
        except OSError as e:
            return self.refuse(500, f"The examples could not be saved on this PC: {e}")
        except (ValueError, TypeError):
            return self.refuse(400, "bad request")

    def examples_prompt(self):
        d = self.examples_request()
        if d is not None:
            self.examples_reply(lambda: {"prompt": EXAMPLES.prompt_for(d)[0]})

    def examples_manual(self):
        """A lab manual (PDF or .docx) in the request body, X-FoCT-Name: its file name."""
        if not self.admin_ok("Examples"):
            return
        n = int(self.headers.get("Content-Length") or 0)
        if not 0 < n <= manual.MANUAL_MAX:
            return self.refuse(400, f"Upload a PDF or Word file of at most {manual.MANUAL_MAX >> 20} MB.")
        try:
            data = self.rfile.read(n)
        except (OSError, socket.timeout):
            return self.refuse(400, "The file did not arrive; try again.")
        name = urllib.parse.unquote(self.headers.get("X-FoCT-Name", "manual"))
        t0 = time.time()

        def add():
            m = EXAMPLES.add_manual(name, data)
            print(f"{time.strftime('%H:%M')}  lab manual read: {m['name']} ({m['pages']} pages, "
                  f"{len(m['experiments'])} experiments, {time.time() - t0:.1f} s)", flush=True)
            return m
        self.examples_reply(add)

    def examples_visibility(self):
        """Hides or shows examples: every lab's, a lab's, one of a lab's own, or one the teacher added."""
        d = self.examples_request(256 * 1024)
        if d is not None:
            def change():
                view = EXAMPLES.set_visibility(d.get("ops"))
                p = view["policy"]
                print(f"{time.strftime('%H:%M')}  examples students see: "
                      + ("none (all hidden)" if p["off"] else f"{len(p['labs_off'])} labs off, "
                         f"{sum(len(v) for v in p['hidden'].values())} hidden"), flush=True)
                return dict(view, exam=EXAM.active())
            self.examples_reply(change)

    def examples_manual_remove(self):
        d = self.examples_request()
        if d is not None:
            self.examples_reply(lambda: EXAMPLES.remove_manual(d.get("id")) or {"ok": True})

    def examples_manual_examples(self):
        d = self.examples_request()
        if d is not None:
            self.examples_reply(lambda: {"examples": EXAMPLES.manual_examples(d.get("id"), d.get("lab"), d.get("numbers"))})

    def examples_read(self):
        d = self.examples_request(examples.REPLY_MAX * 4 + 4096)
        if d is not None:
            def read():
                rows, more = examples.read_reply(d.get("lab"), d.get("reply"), d.get("tool"))
                return {"examples": rows, "notes": [more] if more else []}
            self.examples_reply(read)

    def examples_add(self):
        d = self.examples_request(8 * 1024 * 1024)
        if d is not None:
            def add():
                ids = EXAMPLES.add(d.get("lab"), d.get("examples"), d.get("source"))
                print(f"{time.strftime('%H:%M')}  {len(ids)} example(s) added to {examples.LABS[d['lab']]['name']}", flush=True)
                return {"ids": ids}
            self.examples_reply(add)

    def examples_rename(self):
        d = self.examples_request()
        if d is not None:
            self.examples_reply(lambda: EXAMPLES.rename(d.get("id"), d.get("title"), d.get("about")) or {"ok": True})

    def examples_remove(self):
        d = self.examples_request()
        if d is not None:
            self.examples_reply(lambda: {"removed": EXAMPLES.remove(d.get("ids") or d.get("id"))})

    def examples_import(self):
        d = self.examples_request(40 * 1024 * 1024)
        if d is not None:
            def imp():
                n, bad = EXAMPLES.import_file(d)
                return {"added": n, "skipped": bad}
            self.examples_reply(imp)

    def examples_gemini(self):
        d = self.examples_request()
        if d is not None:
            self.examples_reply(lambda: EXAMPLES.set_gemini(d.get("key"), d.get("model"), bool(d.get("forget"))))

    def examples_models(self):
        d = self.examples_request()
        if d is not None:
            self.examples_reply(lambda: {"models": EXAMPLES.gemini_models()})

    def examples_generate(self):
        d = self.examples_request()
        if d is not None:
            self.examples_reply(lambda: {"job": EXAMPLES.start_generate(d)})

    def examples_sync(self):
        if self.admin_ok("Examples"):
            EXAMPLES.wake()
            self.reply_json({"ok": True})

    def examples_ping(self):
        """Another lab server says its examples changed: this server looks at the servers it lists, soon."""
        self.close_connection = True                       # the (empty) body is not read
        EXAMPLES.ping()
        self.reply_json({"ok": True})

    def send_notebook_examples(self, path, query, head):
        """Jupyter's Examples folder: the teacher's notebooks, listed beside the lab's own (Welcome.ipynb ...). During an
        exam, a student's PC gets neither. False when the request is for the lab's own listing or notebook, as it is."""
        exam = self.no_examples_here()
        students = not self.is_loopback()
        mine = [] if exam else EXAMPLES.notebooks(students)
        teachers = path == NB_DIR or path.startswith(NB_FILES)
        if not exam and not teachers and (path != NB_ROOT or not mine):
            return False
        if path != NB_ROOT and not mine:
            self.send_simple(404, "Not found", head=head)
            return True
        if not self.is_loopback():
            denied = EXAM.gate(self.student_token(), path, query, False, self.client_address[0],
                               self.headers.get("User-Agent", ""))
            if denied:
                self.send_simple(denied[0], denied[1], head=head)
                return True
        if path == NB_ROOT:
            try:
                listing = json.loads((self.web_root / "apps/notebook/api/contents/all.json").read_text(encoding="utf-8"))
                listing["content"] = [c for c in listing.get("content") or [] if c.get("name") != examples.NOTEBOOK_DIR
                                      and not (exam and c.get("type") == "notebook")]
            except (OSError, ValueError, AttributeError):
                return False
            if mine:
                listing["content"].append(EXAMPLES.folder_entry(students))
            body = json.dumps(listing)
        elif path == NB_DIR:
            body = json.dumps(EXAMPLES.notebook_listing(students))
        else:
            nb, _ = EXAMPLES.notebook(path[len(NB_FILES):], students)
            if nb is None:
                self.send_simple(404, "Not found", head=head)
                return True
            body = nb.decode("utf-8")
        self.send_simple(200, body, "application/json; charset=utf-8", head=head)
        return True

    def cookie(self, name):
        for part in self.headers.get("Cookie", "").split(";"):
            key, _, value = part.strip().partition("=")
            if key == name:
                return value
        return None

    def not_modified(self, etag, mtime):
        inm = self.headers.get("If-None-Match")
        if inm:
            return etag in [t.strip() for t in inm.split(",")] or inm.strip() == "*"
        ims = self.headers.get("If-Modified-Since")
        if ims:
            try:
                since = email.utils.parsedate_to_datetime(ims)
                if since.tzinfo is None:
                    since = since.replace(tzinfo=datetime.timezone.utc)
                return int(mtime) <= since.timestamp()
            except (TypeError, ValueError, IndexError, OverflowError):
                return False
        return False

    def send_simple(self, code, text, ctype="text/plain; charset=utf-8", head=False, page=False, extra=(), raw=None):
        if page:
            ctype = "text/html; charset=utf-8"
            text = ("<!doctype html><meta charset=utf-8><title>%d</title>"
                    "<body style='font:16px system-ui;margin:3rem;color:#352f6e'>"
                    "<h1>%d &middot; %s</h1><p><a href='/'>Back to FoCT Virtual Labs</a></p>"
                    % (code, code, text))
        body = raw if raw is not None else text.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for name, value in extra:
            self.send_header(name, value)
        self.common_headers(urllib.parse.urlsplit(self.path).path)
        self.end_headers()
        if not head:
            self.wfile.write(body)
        self.count(len(body))

    # ------------------------------------------------------------ logging
    def log_request(self, code="-", size="-"):
        try:
            code = int(code)
        except (TypeError, ValueError):
            code = 0
        if self.verbose or code >= 400:
            super().log_request(code, size)

    def log_message(self, fmt, *args):
        sys.stderr.write("%s  %s  %s\n" % (time.strftime("%H:%M:%S"), self.client_address[0], fmt % args))


class LabServer(http.server.ThreadingHTTPServer):
    daemon_threads = True
    # 500 PCs opening a lab together make about 3000 connections in a second or two. They must wait in the
    # queue rather than be refused (a refused file leaves that PC's lab half loaded).
    request_queue_size = 4096
    allow_reuse_address = True

    def server_activate(self):
        if sys.platform == "win32":
            # Windows queues only about 200 connections unless the backlog is given as SOMAXCONN_HINT(n),
            # a negative number that Python's listen() does not pass on.
            try:
                import ctypes
                listen = ctypes.windll.ws2_32.listen
                listen.argtypes = [ctypes.c_size_t, ctypes.c_int]
                if listen(self.socket.fileno(), -self.request_queue_size) == 0:
                    return
            except (OSError, AttributeError, ValueError):
                pass
        self.socket.listen(self.request_queue_size)

    def handle_error(self, request, client_address):
        exc = sys.exc_info()[1]
        if isinstance(exc, (ConnectionResetError, BrokenPipeError, ConnectionAbortedError,
                            socket.timeout, ssl.SSLError, TimeoutError)):
            return  # a browser tab was closed mid-download; nothing to report
        super().handle_error(request, client_address)


class TLSLabServer(LabServer):
    """HTTPS variant: the TLS handshake runs in the per-connection thread."""

    def __init__(self, addr, handler, ctx):
        super().__init__(addr, handler)
        self.ctx = ctx

    def finish_request(self, request, client_address):
        request.settimeout(30)
        try:
            tls = self.ctx.wrap_socket(request, server_side=True)
        except (ssl.SSLError, OSError):
            return  # e.g. a PC that has not trusted the lab certificate yet
        try:
            self.RequestHandlerClass(tls, client_address, self)
        finally:
            try:
                tls.close()
            except OSError:
                pass


def lan_addresses():
    ips = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))  # no packet is sent; picks the LAN interface
        ips.append(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip not in ips:
                ips.append(ip)
    except OSError:
        pass
    return [ip for ip in ips if not ip.startswith("127.") and not ip.startswith("169.254.")]


def start(server, name):
    t = threading.Thread(target=server.serve_forever, name=name, daemon=True)
    t.start()
    return t


def outdated_runtimes():
    """What tools/setup.py has to install again after an update of the labs ("git pull"), and what it never has installed,
    as lists of its step names."""
    try:
        r = subprocess.run([sys.executable, "-I", str(SETUP_SCRIPT), "--outdated"], capture_output=True, text=True, timeout=20)
        if r.returncode == 0:
            old, missing = r.stdout.split("\n")[:2]
            return [s.strip().split(",") if s.strip() else [] for s in (old, missing)]
    except (OSError, subprocess.SubprocessError):
        pass
    return [], []


def main():
    ap = argparse.ArgumentParser(description="FoCT Virtual Labs LAN server")
    ap.add_argument("--host", default="0.0.0.0", help="address to listen on (default: all)")
    ap.add_argument("--port", type=int, default=int(os.environ.get("FOCT_PORT", 8080)))
    ap.add_argument("--https", action="store_true", help="also serve HTTPS (creates a lab certificate)")
    ap.add_argument("--https-port", type=int, default=int(os.environ.get("FOCT_HTTPS_PORT", 8443)))
    ap.add_argument("--cert", help="use your own certificate (PEM) instead of the lab one")
    ap.add_argument("--key", help="private key (PEM) for --cert")
    ap.add_argument("--root", default=str(DEFAULT_WEB), help="folder to serve")
    ap.add_argument("--verbose", action="store_true", help="log every request")
    ap.add_argument("--mqtt-port", type=int, default=int(os.environ.get("FOCT_MQTT_PORT", 1883)),
                    help="the IoT Lab's MQTT broker, on the same --host (0: none)")
    ap.add_argument("--data", default=os.environ.get("FOCT_DATA") or None,
                    help="a folder for this server's own data (exam state and submissions, cluster settings, the IoT "
                         "cloud, teachers' examples), to run several servers on one PC; default: beside the web folder")
    args = ap.parse_args()

    web_root = Path(args.root).resolve()
    if not (web_root / "index.html").is_file():
        sys.exit(f"Cannot find {web_root / 'index.html'}")
    missing = [n for n in ("runtimes/pyodide", "runtimes/clang", "vendor/monaco")
               if not (web_root / n).is_dir()]
    if missing:
        print("WARNING: some runtimes are missing (%s).\n"
              "         Run  python tools/setup.py  once, with internet, to install them.\n" % ", ".join(missing))
    elif web_root == DEFAULT_WEB.resolve():
        old, new = outdated_runtimes()
        if old:
            print("WARNING: these parts of the labs were installed for an older version: %s.\n"
                  "         Some labs may not work properly. Run this once, with internet, then start the server again:\n"
                  "         python tools/setup.py --only %s,compress\n" % (", ".join(old), ",".join(old)))
        if new:
            print("NOTE: these parts of the labs are not installed: %s.\n"
                  "      To add them, run this once, with internet, then start the server again:\n"
                  "      python tools/setup.py --only %s,compress\n" % (", ".join(new), ",".join(new)))

    Handler.web_root = web_root
    Handler.verbose = args.verbose
    host = socket.gethostname()
    ips = lan_addresses()
    Handler.info = {"hostname": host, "http_port": args.port,
                    "https_port": args.https_port if args.https else None, "lan_ips": ips}
    global PACKAGES, EXAMPLES, CLOUD, EXAM, MERGE, SUBMISSIONS, CLUSTER
    data = Path(args.data).resolve() if args.data else None
    if data:
        data.mkdir(parents=True, exist_ok=True)
        SUBMISSIONS = data / "submissions"
    EXAM = ExamMode(data / "exam-state.json" if data else EXAM_FILE, SUBMISSIONS)
    MERGE = similarity.Jobs(SUBMISSIONS / ".merge", SUBMISSIONS)
    PACKAGES = packages.Packages(web_root.parent / "packages", web_root)
    names = [*ips, "127.0.0.1", "localhost", host.lower()]
    PACKAGES.me = {f"http://{n}:{args.port}" for n in names}
    if args.https:
        PACKAGES.me |= {f"https://{n}:{args.https_port}" for n in names}
    EXAMPLES = examples.Examples((data or web_root.parent) / "examples", PACKAGES, web_root)
    CLOUD = cloud.Cloud((data or web_root.parent) / "cloud")
    if args.mqtt_port:
        CLOUD.start_broker(args.mqtt_port, args.host)
    CLUSTER = cluster.Cluster(data / "cluster.json" if data else CLUSTER_FILE, PACKAGES.me, lambda: list(PACKAGES.reg["servers"]),
                              web_root, Path(__file__).resolve().parent, generation=lambda: GENERATION.get(web_root))
    PACKAGES.servers_fn, PACKAGES.set_servers_fn = CLUSTER.others, CLUSTER.set_servers   # one list of the lab's servers
    CLUSTER.load_fn = STATS.load
    EXAM.attach(CLUSTER)
    CLOUD.attach(CLUSTER)

    try:
        http_srv = LabServer((args.host, args.port), Handler)
    except OSError as e:
        sys.exit(f"Cannot listen on port {args.port}: {e}\nTry another port:  python server/serve.py --port 8090")
    start(http_srv, "http")

    https_srv = None
    if args.https:
        cert, key = args.cert, args.key
        if not cert:
            sys.path.insert(0, str(Path(__file__).resolve().parent))
            import make_cert
            cert, key = make_cert.ensure(ips, host)
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        ctx.load_cert_chain(cert, key)
        try:
            https_srv = TLSLabServer((args.host, args.https_port), Handler, ctx)
        except OSError as e:
            sys.exit(f"Cannot listen on port {args.https_port}: {e}")
        start(https_srv, "https")

    line = "=" * 64
    print(line)
    print(" FoCT Virtual Labs  -  Faculty of Computer Technology, ADtU")
    print(line)
    print(f" On this computer :  http://localhost:{args.port}/")
    for ip in ips:
        print(f" On the lab LAN   :  http://{ip}:{args.port}/")
    print(f" By name          :  http://{host}:{args.port}/")
    if https_srv:
        for ip in ips or ["localhost"]:
            print(f" Secure (HTTPS)   :  https://{ip}:{args.https_port}/")
        print("   (each PC must trust the lab certificate once - see Help > Secure mode)")
    print(f" Exam mode        :  http://localhost:{args.port}/__exam/control  (on this PC only)")
    print(f" Python packages  :  http://localhost:{args.port}/__packages  (on this PC only)")
    print(f" Examples (AI)    :  http://localhost:{args.port}/__examples  (on this PC only)")
    print(f" Lab servers      :  http://localhost:{args.port}/__cluster  (several servers as one; on this PC only)")
    print(f" IoT Lab cloud    :  http://<this PC>:{args.port}/__cloud/update?api_key=...  (ThingSpeak-style)"
          + (f", MQTT on port {CLOUD.broker_port}" if getattr(CLOUD, "broker_port", None) else ""))
    print(line)
    print(" Students only need a browser (Chrome / Edge / Firefox). Their files are")
    print(" saved on their own PC; only exam work is sent here. Press Ctrl+C to stop.")
    print(line, flush=True)
    exam = EXAM.public()
    if exam["on"]:
        print(f" EXAM MODE IS ON{': ' + exam['title'] if exam['title'] else ''}  (end it on the page above)", flush=True)

    last = None
    try:
        while True:
            time.sleep(60)
            s = STATS.snapshot()
            if s["requests"] != last:
                last = s["requests"]
                print(f"{time.strftime('%H:%M')}  active PCs (5 min): {s['active_pcs_5min']:3d}   "
                      f"requests: {s['requests']}   sent: {s['mb_sent']} MB", flush=True)
    except KeyboardInterrupt:
        print("\nStopping ...")
        http_srv.shutdown()
        if https_srv:
            https_srv.shutdown()


if __name__ == "__main__":
    main()
