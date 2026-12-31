"""FoCT Virtual Labs - several lab servers working as one: a lab cluster (standard library only).

The lab's servers list each other (the same list the Python packages and the teachers' examples share) and share a
cluster key, which the teacher copies from one server's /__cluster page to the others. With the key the servers:
  - look at each other every 2 seconds: up or down, the same version of the labs or not, how many PCs use them;
  - share their exams (exam_mode.py): starting, changing or ending an exam on one server does it on all of them;
    sign-ins, locks and incidents reach every server, and every file a student sends is kept on two servers or more;
  - share the IoT Lab's cloud (cloud.py): MQTT messages reach every server, and the first server that is up numbers
    the channels and their entries, which every server keeps a copy of;
  - spread the PCs (serve.py, web/assets/js/cluster.js): a PC that opens the labs for the first time on a full server
    goes to the server with the most room, a server can hand its PCs to the others before it is switched off, and
    when a server stops answering its open pages carry on with another one.
Every message between servers is signed with the key (HMAC-SHA256 over the request, its body and the time), so a
student's PC cannot pose as a server. Without a key, or with no other server listed, none of this is used.
"""
import base64
import hashlib
import hmac
import ipaddress
import json
import os
import re
import secrets
import socket
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed, TimeoutError as FutureTimeout
from pathlib import Path

HEALTH_EVERY = 2.0             # seconds between looks at the other servers
DOWN_AFTER = 3                 # looks without an answer before a server counts as down (about 6 seconds)
SKEW_MAX = 300                 # seconds a signed message may be off: the servers' clocks must be within 5 minutes
MAX_PCS = 100                  # PCs one server takes before new ones go elsewhere (one lab room on gigabit)
ACTIVE_S = 120                 # a PC counts as using a server until 2 minutes after its last request
VERSION_EVERY = 60             # seconds between looks at this server's own files (has the lab been updated?)
HEADER = "X-FoCT-Cluster"
UA = "FoCT-Virtual-Labs-cluster"
DIRECT = urllib.request.build_opener(urllib.request.ProxyHandler({}))      # the lab network, never a proxy
# FoCT's own apps: their files decide whether two servers run the same version of the labs
OWN_APPS = ("code", "sql", "mongo", "spice", "cdtools", "netsim", "packets", "oslab", "linux", "syssoft", "i8086", "iot",
            "web", "git", "asm", "chain", "quantum")
SERVER_FILES = (".py", ".html", ".vbs")


def clean_key(text):
    """The key as typed or pasted (dashes, spaces and case do not matter), or "" if it is not one."""
    k = re.sub(r"[^A-Za-z0-9]", "", str(text or "")).upper()
    return k if 24 <= len(k) <= 64 else ""


def new_key():
    raw = base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")        # 32 letters and digits, 160 bits
    return "-".join(raw[i:i + 4] for i in range(0, len(raw), 4))


def show_key(k):
    return "-".join(k[i:i + 4] for i in range(0, len(k), 4)) if k else ""


def split_url(url):
    """'http://host:port' -> (scheme, host, port)."""
    u = urllib.parse.urlsplit(url)
    return u.scheme, (u.hostname or "").lower(), u.port or (443 if u.scheme == "https" else 80)


class Version:
    """A short hash of FoCT's own files (pages, scripts, the server) and of the third-party runtimes' versions:
    two servers with the same value send the students the same labs. Files are hashed again only when they change."""

    def __init__(self, web_root, server_dir, generation=lambda: ""):
        self.web, self.server, self.generation = Path(web_root), Path(server_dir), generation
        self.seen = {}                        # path -> (mtime_ns, size, digest)
        self.value = ""
        self.lock = threading.Lock()

    def _files(self):
        yield from self.web.glob("*.html")
        for top in [self.web / "assets"] + [self.web / "apps" / a for a in OWN_APPS]:
            for p in top.rglob("*"):
                if p.suffix not in (".gz", ".br") and p.is_file():
                    yield p
        for p in self.server.glob("*"):
            if p.suffix in SERVER_FILES and p.is_file():
                yield p

    def compute(self):
        h = hashlib.sha1()
        seen = {}
        for p in sorted(self._files()):
            try:
                st = p.stat()
                old = self.seen.get(p)
                if old and old[0] == st.st_mtime_ns and old[1] == st.st_size:
                    digest = old[2]
                else:
                    digest = hashlib.sha1(p.read_bytes()).hexdigest()
                seen[p] = (st.st_mtime_ns, st.st_size, digest)
                rel = p.relative_to(self.web if self.web in p.parents else self.server.parent).as_posix()
                h.update(rel.encode() + b"\0" + digest.encode() + b"\0")
            except (OSError, ValueError):
                continue
        h.update(str(self.generation()).encode())
        with self.lock:
            self.seen, self.value = seen, h.hexdigest()[:12]
        return self.value


class Cluster:
    def __init__(self, path, me_urls, servers_before, web_root, server_dir, generation=lambda: ""):
        self.path = Path(path)
        self.me_urls = set(me_urls)           # this server's own addresses, as http://host:port
        self.lock = threading.Lock()
        # servers: the lab's other servers, which also share the Python packages and the teachers' examples (before
        # the cluster, that list was the packages page's: servers_before brings it here once)
        self.cfg = {"id": secrets.token_hex(4), "key": "", "servers": None, "max_pcs": MAX_PCS, "balance": True,
                    "drain": False, "drain_since": None}
        try:
            saved = json.loads(self.path.read_text(encoding="utf-8"))
            for k in self.cfg:
                if k in saved:
                    self.cfg[k] = saved[k]
            self.cfg["key"] = clean_key(self.cfg["key"])
            if not re.fullmatch(r"[0-9a-f]{8}", str(self.cfg["id"])):
                self.cfg["id"] = secrets.token_hex(4)
        except (OSError, ValueError, TypeError, AttributeError):
            pass
        if not isinstance(self.cfg["servers"], list):
            try:
                self.cfg["servers"] = [s for s in servers_before() if isinstance(s, str)]
            except Exception:  # noqa: BLE001
                self.cfg["servers"] = []
        self._save()
        self.peers = {}                       # address -> what its last look found
        self.listeners = []                   # fn(address, up) when another server comes up or goes down
        self.load_fn = lambda: {"pcs": 0, "mbps": 0.0}           # serve.py: this server's PCs and traffic
        self.exam_fn = lambda: {}                                # exam_mode: the exam this server runs
        self.pool = ThreadPoolExecutor(max_workers=24, thread_name_prefix="cluster")
        self.version = Version(web_root, server_dir, generation)
        self._addr = {}                       # host -> (time, {IPv4 addresses}) for 60 seconds
        self._wake = threading.Event()
        threading.Thread(target=self._version_loop, name="cluster-version", daemon=True).start()
        threading.Thread(target=self._health_loop, name="cluster-health", daemon=True).start()

    # ------------------------------------------------------------ settings
    @property
    def id(self):
        return self.cfg["id"]

    @property
    def _key(self):
        return self.cfg["key"].encode()

    def _save(self):
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_name(self.path.name + ".tmp")
            tmp.write_text(json.dumps(self.cfg, indent=1), encoding="utf-8")
            os.replace(tmp, self.path)
        except OSError:
            pass

    def others(self):
        """The lab's other servers (http://host:port), as typed on the cluster or the packages page."""
        return [u for u in self.cfg["servers"] if u not in self.me_urls]

    def set_servers(self, servers):
        with self.lock:
            self.cfg["servers"] = [u for u in dict.fromkeys(servers) if u not in self.me_urls][:8]
            self._save()
        self._wake.set()

    def active(self):
        """The lab has other servers and a key to talk to them."""
        return bool(self.cfg["key"]) and bool(self.others())

    def fingerprint(self):
        """Tells servers (and the teacher) whether two keys are the same, without showing the key."""
        return hashlib.sha256(b"foct-cluster\0" + self._key).hexdigest()[:8] if self.cfg["key"] else ""

    def set_key(self, key):
        key = clean_key(key)
        if not key:
            raise ValueError("Please check the cluster key: copy it from another lab server's cluster page.")
        with self.lock:
            self.cfg["key"] = key
            self._save()
        self.peers.clear()
        self._wake.set()

    def set_settings(self, max_pcs=None, balance=None):
        with self.lock:
            if max_pcs is not None:
                self.cfg["max_pcs"] = max(0, min(5000, int(max_pcs)))
            if balance is not None:
                self.cfg["balance"] = bool(balance)
            self._save()

    def set_drain(self, on):
        with self.lock:
            self.cfg["drain"] = bool(on)
            self.cfg["drain_since"] = time.time() if on else None
            self._save()

    def draining(self):
        return bool(self.cfg["drain"]) and self.active()

    # ------------------------------------------------------------ signing
    def _mac(self, method, target, t, sender, body):
        msg = f"{method}\n{target}\n{t}\n{sender}\n".encode() + hashlib.sha256(body or b"").digest()
        return hmac.new(self._key, msg, hashlib.sha256).hexdigest()

    def sign(self, method, target, body=b""):
        t = int(time.time())
        return f"{self.id}.{t}.{self._mac(method, target, t, self.id, body)}"

    def verify(self, header, method, target, body=b""):
        """The id of the server that signed this request, or None."""
        if not self.cfg["key"] or not header:
            return None
        try:
            sender, t, mac = str(header).split(".", 2)
            t = int(t)
        except ValueError:
            return None
        if abs(time.time() - t) > SKEW_MAX or not re.fullmatch(r"[0-9a-f]{8}", sender) or sender == self.id:
            return None
        return sender if hmac.compare_digest(self._mac(method, target, t, sender, body), mac) else None

    def token_sig(self, *parts):
        """A signature the servers can check without asking each other (a student's sign-in, say)."""
        if not self.cfg["key"]:
            return ""
        return hmac.new(self._key, "\0".join(str(p) for p in parts).encode(), hashlib.sha256).hexdigest()[:32]

    def check_token_sig(self, sig, *parts):
        good = self.token_sig(*parts)
        return bool(good) and hmac.compare_digest(good, str(sig or ""))

    # ------------------------------------------------------------ talking to the other servers
    def resolve(self, host):
        """IPv4 addresses of a host name (cached for a minute)."""
        host = (host or "").lower().strip("[]")
        try:
            ipaddress.ip_address(host)
            return {host}
        except ValueError:
            pass
        if host == "localhost":
            return {"127.0.0.1"}
        hit = self._addr.get(host)
        if hit and time.time() - hit[0] < 60:
            return hit[1]
        try:
            ips = {i[4][0] for i in socket.getaddrinfo(host, None, socket.AF_INET)}
        except OSError:
            ips = set()
        self._addr[host] = (time.time(), ips)
        return ips

    def _at(self, url):
        """The address to connect to: the host's IPv4 address, so a slow name lookup does not count against a look."""
        scheme, host, port = split_url(url)
        ips = sorted(self.resolve(host))
        return f"{scheme}://{ips[0] if ips else host}:{port}"

    def request(self, url, method, target, body=b"", timeout=3.0, headers=None):
        """A signed request to another server: (status, body bytes, headers). Raises OSError when it cannot be reached."""
        req = urllib.request.Request(self._at(url) + target, data=body if method == "POST" else None, method=method,
                                     headers={HEADER: self.sign(method, target, body), "User-Agent": UA,
                                              "Content-Type": "application/octet-stream", **(headers or {})})
        try:
            with DIRECT.open(req, timeout=timeout) as r:
                return r.status, r.read(), r.headers
        except urllib.error.HTTPError as e:
            return e.code, e.read(), e.headers

    def get_json(self, url, target, timeout=3.0):
        st, body, _ = self.request(url, "GET", target, timeout=timeout)
        if st != 200:
            raise OSError(f"{url} answered {st}")
        return json.loads(body)

    def post_json(self, url, target, obj, timeout=3.0):
        st, body, _ = self.request(url, "POST", target, json.dumps(obj, separators=(",", ":")).encode(), timeout,
                                   {"Content-Type": "application/json"})
        if st != 200:
            raise OSError(f"{url} answered {st}: {body[:200]!r}")
        return json.loads(body or b"{}")

    def post_all(self, target, body, headers=None, need=1, timeout=4.0, urls=None):
        """Send to every server that is up (in parallel). Returns once `need` of them took it, or all answered, or
        the time ran out: the number that took it."""
        urls = self.up() if urls is None else urls
        if not urls:
            return 0
        futs = [self.pool.submit(self.request, u, "POST", target, body, timeout, headers) for u in urls]
        ok = 0
        try:
            for f in as_completed(futs, timeout=timeout + 1):
                try:
                    if f.result()[0] == 200:
                        ok += 1
                except (OSError, ValueError):
                    pass
                if ok >= need:
                    break
        except FutureTimeout:
            pass
        return ok

    def broadcast(self, target, obj):
        """Send to every server that is up, without waiting (what does not arrive, the regular comparisons bring)."""
        body = json.dumps(obj, separators=(",", ":")).encode()
        for u in self.up():
            self.pool.submit(self._quiet, u, target, body)

    def _quiet(self, url, target, body):
        try:
            self.request(url, "POST", target, body, 5.0, {"Content-Type": "application/json"})
        except (OSError, ValueError):
            pass

    # ------------------------------------------------------------ looking at each other
    def _version_loop(self):
        while True:
            try:
                self.version.compute()
            except Exception:  # noqa: BLE001 - keep looking
                pass
            time.sleep(VERSION_EVERY)

    def _health_loop(self):
        while True:
            try:
                urls = self.others() if self.cfg["key"] else []
                futs = [self.pool.submit(self._look, u) for u in urls]
                for f in futs:
                    try:
                        f.result(timeout=6)
                    except Exception:  # noqa: BLE001
                        pass
                for u in [u for u in list(self.peers) if u not in urls]:
                    self.peers.pop(u, None)
            except Exception:  # noqa: BLE001 - never stop looking
                pass
            self._wake.wait(HEALTH_EVERY)
            self._wake.clear()

    def _look(self, url):
        old = self.peers.get(url) or {"ok": False, "fails": DOWN_AFTER, "since": time.time()}
        p = dict(old)
        t0 = time.time()
        try:
            st, body, _ = self.request(url, "GET", "/__cluster/peer/status", timeout=1.5)
            if st == 403:
                p.update(ok=False, fails=DOWN_AFTER, keyok=False, error="has another cluster key (or none)")
            elif st != 200:
                raise OSError(f"answered {st}")
            else:
                info = json.loads(body)
                if info.get("app") != "FoCT Virtual Labs":
                    raise ValueError("not a FoCT Virtual Labs server")
                p.update(info)
                p.update(ok=True, fails=0, keyok=True, error="", seen=time.time(),
                         skew=round(info.get("t", t0) - (t0 + time.time()) / 2, 1), rtt=round((time.time() - t0) * 1000))
        except (OSError, ValueError) as e:
            p["fails"] = p.get("fails", 0) + 1
            p["error"] = str(getattr(e, "reason", None) or e)[:120]
            if p["fails"] >= DOWN_AFTER:
                p["ok"] = False
        if p["ok"] != old.get("ok"):
            p["since"] = time.time()
        self.peers[url] = p
        if p["ok"] != old.get("ok"):
            for fn in list(self.listeners):
                try:
                    fn(url, p["ok"])
                except Exception:  # noqa: BLE001
                    pass

    def up(self):
        """The other servers that are up and share the key."""
        return [u for u, p in list(self.peers.items()) if p.get("ok")] if self.cfg["key"] else []

    def url_of(self, sid):
        return next((u for u, p in list(self.peers.items()) if p.get("id") == sid), None)

    def status(self):
        """What this server tells the others every 2 seconds."""
        load = self.load_fn()
        return {"app": "FoCT Virtual Labs", "id": self.id, "fp": self.fingerprint(), "version": self.version.value,
                "t": time.time(), "pcs": load.get("pcs", 0), "mbps": load.get("mbps", 0.0),
                "max_pcs": self.cfg["max_pcs"], "balance": bool(self.cfg["balance"]), "drain": bool(self.cfg["drain"]),
                "exam": self.exam_fn()}

    def leader(self):
        """The server that numbers the IoT cloud's channels: the first one that is up, by id. None when it is this one."""
        best, url = self.id, None
        for u, p in list(self.peers.items()):
            if p.get("ok") and p.get("id") and p["id"] < best:
                best, url = p["id"], u
        return url

    # ------------------------------------------------------------ where PCs should go
    def full(self):
        n = self.cfg["max_pcs"]
        return bool(n) and self.load_fn().get("pcs", 0) >= n

    def pick(self, exclude=()):
        """The other server with the most room, for a PC that should not stay here: up, the same version of the labs,
        not handing its own PCs away and not full. None if there is none."""
        mine = self.version.value
        best = None
        for u, p in list(self.peers.items()):
            if not p.get("ok") or u in exclude or p.get("drain") or (mine and p.get("version") != mine):
                continue
            cap = p.get("max_pcs") or 0
            if cap and p.get("pcs", 0) >= cap:
                continue
            room = 1.0 - p.get("pcs", 0) / (cap or MAX_PCS)
            score = (room, -float(p.get("mbps") or 0))
            if best is None or score > best[0]:
                best = (score, u)
        return best[1] if best else None

    def for_pages(self):
        """For the pages (served with /__exam): the other servers they can carry on with, best first, and the server
        to move to when this one hands its PCs away."""
        if not self.active():
            return None
        ups = [(u, p) for u, p in list(self.peers.items()) if p.get("ok")]
        mine = self.version.value
        ups.sort(key=lambda up: (bool(up[1].get("drain")), up[1].get("version") != mine,
                                 up[1].get("pcs", 0) / ((up[1].get("max_pcs") or MAX_PCS) or 1)))
        return {"fp": self.fingerprint(), "servers": [u for u, _ in ups], "move": self.pick() if self.draining() else None}

    def member_origin(self, origin):
        """True when a page's origin (http://host:port) is one of the lab's servers, this one included."""
        try:
            scheme, host, port = split_url(origin)
        except ValueError:
            return False
        if scheme not in ("http", "https") or not host:
            return False
        addrs = self.resolve(host)
        if not addrs:
            return False
        for url in list(self.others()) + list(self.me_urls):
            try:
                s2, h2, p2 = split_url(url)
            except ValueError:
                continue
            if p2 == port and s2 == scheme and addrs & self.resolve(h2):
                return True
        return False

    def view(self):
        """For the cluster page on the server PC."""
        load = self.load_fn()
        rows = []
        mine = self.version.value
        for u in self.others():
            p = dict(self.peers.get(u) or {"ok": False, "error": "not looked at yet"})
            rows.append({"url": u, "ok": bool(p.get("ok")), "error": p.get("error", ""), "keyok": p.get("keyok"),
                         "id": p.get("id", ""), "same": bool(mine) and p.get("version") == mine,
                         "version": p.get("version", ""), "pcs": p.get("pcs"), "mbps": p.get("mbps"),
                         "max_pcs": p.get("max_pcs"), "drain": p.get("drain"), "exam": p.get("exam") or {},
                         "skew": p.get("skew"), "rtt": p.get("rtt"), "since": p.get("since")})
        leader = self.leader()
        return {"id": self.id, "key": show_key(self.cfg["key"]), "fp": self.fingerprint(), "version": mine,
                "max_pcs": self.cfg["max_pcs"], "balance": bool(self.cfg["balance"]), "drain": bool(self.cfg["drain"]),
                "drain_since": self.cfg["drain_since"], "pcs": load.get("pcs", 0), "mbps": load.get("mbps", 0.0),
                "servers": rows, "active": self.active(), "cloud_leader": leader or "this server",
                "me": sorted(u for u in self.me_urls if not re.match(r"https?://(127\.|localhost)", u)),
                "exam": self.exam_fn(), "now": time.time()}
