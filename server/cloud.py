"""FoCT Virtual Labs - the IoT Lab's cloud, on the lab server (standard library only).

Channels like ThingSpeak's: a channel has up to 8 fields, a write key and a read key; devices write with
    /__cloud/update?api_key=KEY&field1=23.5&field2=60
and read with /__cloud/channels/ID/feeds.json, /fields/N.json, /fields/N/last.txt, /feeds/last.json (the same answers
as ThingSpeak's, so a sketch for ThingSpeak needs only the server's address). In the lab, channels can be read by all.

MQTT: publish and subscribe, with + and # in filters and retained messages. The lab's pages use it over HTTP
(POST /__cloud/mqtt/publish, long-poll GET /__cloud/mqtt/poll); real devices and tools on the LAN can use the MQTT
broker on port 1883 (MQTT 3.1.1, QoS 0 and 1), which shares the same topics.

Everything is kept in cloud/ next to web/ (channels.json, feeds/<id>.jsonl, retained.json).
"""
import asyncio
import json
import re
import secrets
import threading
import time
from collections import deque
from pathlib import Path

FIELDS = 8
FEED_KEEP = 20000            # entries kept per channel
MIN_GAP = 1.0                # seconds between two updates of a channel (ThingSpeak's free plan: 15)
TOPIC_MAX, PAYLOAD_MAX = 200, 64 * 1024
LOG_KEEP = 5000              # MQTT messages kept for the pollers


def now_iso(t=None):
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(t if t is not None else time.time()))


def topic_ok(topic):
    return isinstance(topic, str) and 0 < len(topic) <= TOPIC_MAX and "+" not in topic and "#" not in topic and "\0" not in topic


def filter_ok(f):
    if not isinstance(f, str) or not 0 < len(f) <= TOPIC_MAX:
        return False
    parts = f.split("/")
    return all(p in ("+", "#") or ("+" not in p and "#" not in p) for p in parts) and "#" not in parts[:-1]


def matches(f, topic):
    """Does an MQTT topic filter (with + and #) match a topic?"""
    fp, tp = f.split("/"), topic.split("/")
    for i, part in enumerate(fp):
        if part == "#":
            return True
        if i >= len(tp) or (part != "+" and part != tp[i]):
            return False
    return len(fp) == len(tp)


class Cloud:
    def __init__(self, root):
        self.root = Path(root)
        (self.root / "feeds").mkdir(parents=True, exist_ok=True)
        self.lock = threading.Lock()
        self.cond = threading.Condition(self.lock)
        self.channels = {}                   # id -> channel record (with keys)
        self.feeds = {}                      # id -> deque of entries (loaded when first used)
        self.last_update = {}
        self.seq = 0
        self.log = deque(maxlen=LOG_KEEP)    # (seq, topic, payload, retain, t, origin)
        self.retained = {}
        self.topic_stats = {}                # topic -> [count, last payload, t]
        self.listeners = []                  # fn(seq, topic, payload, retain) for the TCP broker
        try:
            for c in json.loads((self.root / "channels.json").read_text(encoding="utf-8")):
                self.channels[int(c["id"])] = c
        except (OSError, ValueError, KeyError, TypeError):
            pass
        try:
            self.retained = {k: v for k, v in json.loads((self.root / "retained.json").read_text(encoding="utf-8")).items() if topic_ok(k)}
        except (OSError, ValueError, AttributeError):
            pass

    # ------------------------------------------------------------------ channels
    def _save_channels(self):
        tmp = self.root / "channels.json.tmp"
        tmp.write_text(json.dumps(list(self.channels.values()), indent=1), encoding="utf-8")
        tmp.replace(self.root / "channels.json")

    @staticmethod
    def public(c):
        return {k: v for k, v in c.items() if k not in ("write_key", "read_key")}

    def list_channels(self):
        with self.lock:
            return [self.public(c) for c in sorted(self.channels.values(), key=lambda c: c["id"])]

    def create(self, name, fields, owner=""):
        name = re.sub(r"[\x00-\x1f]", "", str(name or "")).strip()[:60] or "My channel"
        fields = [re.sub(r"[\x00-\x1f]", "", str(f or "")).strip()[:40] for f in (fields or [])][:FIELDS]
        with self.lock:
            cid = max(self.channels, default=0) + 1
            t = now_iso()
            c = {"id": cid, "name": name, "owner": str(owner or "")[:60], "created_at": t, "updated_at": t, "last_entry_id": 0,
                 "write_key": secrets.token_hex(8).upper(), "read_key": secrets.token_hex(8).upper()}
            for i in range(FIELDS):
                c[f"field{i + 1}"] = (fields[i] if i < len(fields) else "") or (f"Field {i + 1}" if i < max(1, len(fields)) else "")
            self.channels[cid] = c
            self.feeds[cid] = deque(maxlen=FEED_KEEP)
            self._save_channels()
            return dict(c)

    def _feed(self, cid):
        if cid not in self.feeds:
            d = deque(maxlen=FEED_KEEP)
            try:
                with open(self.root / "feeds" / f"{cid}.jsonl", encoding="utf-8") as f:
                    for line in f:
                        try:
                            d.append(json.loads(line))
                        except ValueError:
                            pass
            except OSError:
                pass
            self.feeds[cid] = d
        return self.feeds[cid]

    def by_key(self, key):
        key = str(key or "").strip().upper()
        return next((c for c in self.channels.values() if key and c["write_key"] == key), None)

    def update(self, key, values, status=None):
        """A device writes: the new entry's id, or 0 (ThingSpeak's answer) for a wrong key, no fields or too soon."""
        with self.lock:
            c = self.by_key(key)
            if not c:
                return 0
            entry = {}
            for i in range(1, FIELDS + 1):
                v = values.get(f"field{i}")
                if v is not None and str(v) != "":
                    entry[f"field{i}"] = str(v)[:255]
            if not entry and not status:
                return 0
            t = time.time()
            if t - self.last_update.get(c["id"], 0) < MIN_GAP:
                return 0
            self.last_update[c["id"]] = t
            c["last_entry_id"] += 1
            c["updated_at"] = now_iso(t)
            e = {"created_at": c["updated_at"], "entry_id": c["last_entry_id"], **entry}
            if status:
                e["status"] = str(status)[:255]
            self._feed(c["id"]).append(e)
            try:
                with open(self.root / "feeds" / f"{c['id']}.jsonl", "a", encoding="utf-8") as f:
                    f.write(json.dumps(e) + "\n")
            except OSError:
                pass
            self._save_channels()
            return c["last_entry_id"]

    def feeds_of(self, cid, results=100, field=None):
        with self.lock:
            c = self.channels.get(cid)
            if not c:
                return None
            results = max(1, min(8000, int(results or 100)))
            entries = list(self._feed(cid))[-results:]
            if field:
                entries = [{"created_at": e["created_at"], "entry_id": e["entry_id"], f"field{field}": e.get(f"field{field}")} for e in entries]
            else:
                entries = [{"created_at": e["created_at"], "entry_id": e["entry_id"], **{f"field{i}": e.get(f"field{i}") for i in range(1, FIELDS + 1) if c.get(f"field{i}")}} for e in entries]
            return {"channel": self.public(c), "feeds": entries}

    def last(self, cid, field=None):
        with self.lock:
            c = self.channels.get(cid)
            if not c:
                return None
            feed = self._feed(cid)
            if field:
                for e in reversed(feed):
                    if e.get(f"field{field}") is not None:
                        return e
                return {}
            return feed[-1] if feed else {}

    def clear(self, cid, key, delete=False):
        with self.lock:
            c = self.channels.get(cid)
            if not c or str(key or "").strip().upper() != c["write_key"]:
                return False
            self.feeds[cid] = deque(maxlen=FEED_KEEP)
            try:
                (self.root / "feeds" / f"{cid}.jsonl").unlink()
            except OSError:
                pass
            if delete:
                del self.channels[cid]
            else:
                c["last_entry_id"] = 0
            self._save_channels()
            return True

    # ------------------------------------------------------------------ MQTT
    def publish(self, topic, payload, retain=False, origin=""):
        if not topic_ok(topic):
            raise ValueError("A topic is up to 200 characters, with no + or #.")
        payload = str(payload)[:PAYLOAD_MAX]
        with self.cond:
            self.seq += 1
            seq = self.seq
            t = time.time()
            self.log.append((seq, topic, payload, bool(retain), t, str(origin)[:40]))
            st = self.topic_stats.setdefault(topic, [0, "", 0])
            st[0] += 1; st[1] = payload[:200]; st[2] = t
            if retain:
                if payload == "":
                    self.retained.pop(topic, None)
                else:
                    self.retained[topic] = payload
                try:
                    (self.root / "retained.json").write_text(json.dumps(self.retained), encoding="utf-8")
                except OSError:
                    pass
            self.cond.notify_all()
            listeners = list(self.listeners)
        for fn in listeners:
            try:
                fn(seq, topic, payload, bool(retain))
            except Exception:  # noqa: BLE001 - a broken connection must not stop the others
                pass
        return seq

    def poll(self, filters, since, wait=20.0):
        """Messages after seq since that match the filters, waiting up to wait seconds for one. since 0: the
        retained messages that match first."""
        filters = [f for f in filters if filter_ok(f)][:20]
        end = time.time() + max(0.0, min(25.0, wait))
        with self.cond:
            if since <= 0:
                out = [{"seq": 0, "topic": t, "payload": p, "retain": True} for t, p in sorted(self.retained.items()) if any(matches(f, t) for f in filters)]
                return {"seq": self.seq, "messages": out}
            if since > self.seq:            # the server restarted
                since = 0
            while True:
                out = [{"seq": s, "topic": t, "payload": p, "retain": r, "t": tt} for (s, t, p, r, tt, _) in self.log
                       if s > since and any(matches(f, t) for f in filters)]
                left = end - time.time()
                if out or left <= 0:
                    return {"seq": self.seq, "messages": out[-500:]}
                self.cond.wait(left)

    def topics(self):
        with self.lock:
            return [{"topic": t, "count": c, "last": p, "t": tt, "retained": t in self.retained}
                    for t, (c, p, tt) in sorted(self.topic_stats.items(), key=lambda kv: -kv[1][2])][:300]

    def status(self):
        with self.lock:
            return {"ok": True, "channels": len(self.channels), "topics": len(self.topic_stats), "seq": self.seq,
                    "broker": getattr(self, "broker_port", None), "min_gap": MIN_GAP}

    # ------------------------------------------------------------------ the MQTT broker on TCP (MQTT 3.1.1)
    def start_broker(self, port=1883, say=print):
        """Run the broker in a thread of its own. Returns False when the port is taken."""
        ready = threading.Event()
        state = {}

        def run():
            loop = asyncio.new_event_loop()
            asyncio.set_event_loop(loop)
            try:
                server = loop.run_until_complete(asyncio.start_server(lambda r, w: self._client(r, w, loop), "0.0.0.0", port))
            except OSError as e:
                state["error"] = str(e)
                ready.set()
                return
            self.broker_port = port
            ready.set()
            loop.run_until_complete(server.serve_forever())

        threading.Thread(target=run, name="mqtt-broker", daemon=True).start()
        ready.wait(5)
        if "error" in state:
            say(f"  MQTT broker: port {port} not available ({state['error']})")
            return False
        say(f"  MQTT broker for the IoT Lab on port {port}")
        return True

    async def _client(self, reader, writer, loop):
        subs, alive = set(), {"on": True}
        out = asyncio.Queue()

        def deliver(seq, topic, payload, retain):         # called from any thread
            if alive["on"] and any(matches(f, topic) for f in subs):
                loop.call_soon_threadsafe(out.put_nowait, publish_packet(topic, payload, False))

        async def sender():
            while alive["on"]:
                pkt = await out.get()
                if pkt is None:
                    break
                writer.write(pkt)
                await writer.drain()

        send_task = None
        try:
            ptype, flags, body = await read_packet(reader, timeout=10)
            if ptype != 1 or len(body) < 10:
                return
            n = int.from_bytes(body[0:2], "big")
            proto, level = body[2:2 + n], body[2 + n]
            if proto not in (b"MQTT", b"MQIsdp"):
                return
            keep = int.from_bytes(body[4 + n:6 + n], "big")
            cid_len = int.from_bytes(body[6 + n:8 + n], "big")
            client_id = body[8 + n:8 + n + cid_len].decode("utf-8", "replace")
            writer.write(bytes([0x20, 2, 0, 0 if level in (3, 4) else 1]))
            await writer.drain()
            with self.lock:
                self.listeners.append(deliver)
            send_task = asyncio.ensure_future(sender())
            while True:
                ptype, flags, body = await read_packet(reader, timeout=(keep * 1.5 + 5) if keep else None)
                if ptype == 3:                                  # PUBLISH
                    qos = (flags >> 1) & 3
                    tl = int.from_bytes(body[0:2], "big")
                    topic = body[2:2 + tl].decode("utf-8", "replace")
                    pos = 2 + tl
                    pid = None
                    if qos:
                        pid = body[pos:pos + 2]
                        pos += 2
                    payload = body[pos:].decode("utf-8", "replace")
                    try:
                        await loop.run_in_executor(None, self.publish, topic, payload, bool(flags & 1), "mqtt:" + client_id)
                    except ValueError:
                        pass
                    if qos == 1:
                        await out.put(bytes([0x40, 2]) + pid)
                elif ptype == 8:                                # SUBSCRIBE
                    pid, pos, granted, new = body[0:2], 2, [], []
                    while pos < len(body):
                        fl = int.from_bytes(body[pos:pos + 2], "big")
                        f = body[pos + 2:pos + 2 + fl].decode("utf-8", "replace")
                        pos += 3 + fl
                        if filter_ok(f):
                            subs.add(f); new.append(f); granted.append(0)
                        else:
                            granted.append(0x80)
                    await out.put(bytes([0x90, 2 + len(granted)]) + pid + bytes(granted))
                    with self.lock:
                        keepers = [(t, p) for t, p in self.retained.items() if any(matches(f, t) for f in new)]
                    for t, p in keepers:
                        await out.put(publish_packet(t, p, True))
                elif ptype == 10:                               # UNSUBSCRIBE
                    pid, pos = body[0:2], 2
                    while pos < len(body):
                        fl = int.from_bytes(body[pos:pos + 2], "big")
                        subs.discard(body[pos + 2:pos + 2 + fl].decode("utf-8", "replace"))
                        pos += 2 + fl
                    await out.put(bytes([0xB0, 2]) + pid)
                elif ptype == 12:                               # PINGREQ
                    await out.put(bytes([0xD0, 0]))
                elif ptype == 14:                               # DISCONNECT
                    break
                elif ptype == 4:                                # PUBACK from the client
                    pass
                else:
                    break
        except (asyncio.IncompleteReadError, asyncio.TimeoutError, ConnectionError, OSError, IndexError, ValueError):
            pass
        finally:
            alive["on"] = False
            with self.lock:
                if deliver in self.listeners:
                    self.listeners.remove(deliver)
            if send_task:
                out.put_nowait(None)
            try:
                writer.close()
            except Exception:  # noqa: BLE001
                pass


def publish_packet(topic, payload, retain):
    t, p = topic.encode("utf-8"), payload.encode("utf-8")
    body = len(t).to_bytes(2, "big") + t + p
    return bytes([0x30 | (1 if retain else 0)]) + remaining_length(len(body)) + body


def remaining_length(n):
    out = bytearray()
    while True:
        b = n % 128
        n //= 128
        out.append(b | (0x80 if n else 0))
        if not n:
            return bytes(out)


async def read_packet(reader, timeout=None):
    head = await asyncio.wait_for(reader.readexactly(1), timeout)
    n, mult = 0, 1
    for _ in range(4):
        b = (await asyncio.wait_for(reader.readexactly(1), timeout))[0]
        n += (b & 127) * mult
        mult *= 128
        if not b & 128:
            break
    if n > PAYLOAD_MAX + 1024:
        raise ValueError("packet too large")
    body = await asyncio.wait_for(reader.readexactly(n), timeout) if n else b""
    return head[0] >> 4, head[0] & 15, body
