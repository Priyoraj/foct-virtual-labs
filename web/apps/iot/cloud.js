// FoCT Virtual Labs - IoT Lab: the lab cloud as the lab's pages and its boards use it. On the lab server it is
// server/cloud.py at /__cloud (shared by the whole lab, with an MQTT broker on port 1883 for real devices); with no
// lab server (the online version, or a page opened from disk) the same channels and MQTT live in this browser only.
//
// Boards reach it as they would the internet: an HTTP request to api.thingspeak.com (or to the lab server, or to
// "lab") goes to the lab's channels; an MQTT broker's name, whatever it is, means the lab's broker. The lab has no
// internet, so any other address cannot be reached.
const BASE = "/__cloud";
export const CLOUD_HOSTS = new Set(["api.thingspeak.com", "thingspeak.com", "www.thingspeak.com", "lab", "cloud", "cloud.lab", "lab.cloud", "iot.lab"]);
export const BROKER_HOSTS = ["broker.hivemq.com", "test.mosquitto.org", "broker.emqx.io", "mqtt.eclipseprojects.io", "lab", "broker.lab"];

/** Does an MQTT topic filter (with + and #) match a topic? */
export function matches(f, topic) {
  const fp = f.split("/"), tp = topic.split("/");
  for (let i = 0; i < fp.length; i++) {
    if (fp[i] === "#") return true;
    if (i >= tp.length || (fp[i] !== "+" && fp[i] !== tp[i])) return false;
  }
  return fp.length === tp.length;
}

export class Cloud {
  constructor() {
    this.mode = null;
    this.subs = new Set();            // { filter, fn }
    this.seq = 0;
    this.loop = null;
    this.listeners = new Set();       // fn(topic, payload, retain): every message (the Cloud view)
  }
  async ready() {
    if (this.mode) return this.mode;
    if (!this.probe) {
      this.probe = (async () => {
        try {
          const r = await fetch(BASE + "/status", { cache: "no-store" });
          this.info = r.ok ? await r.json() : null;
          this.mode = r.ok && this.info && this.info.ok ? "server" : "local";
        } catch { this.mode = "local"; }
        if (this.mode === "local") this.local = new LocalCloud((t, p, r) => this.dispatch(t, p, r));
        return this.mode;
      })();
    }
    return this.probe;
  }
  async json(path, body) {
    const r = await fetch(BASE + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
    const t = await r.text();
    try { return JSON.parse(t); } catch { return t; }
  }

  // ------------------------------------------------------------------------------------------ channels
  async channels() { await this.ready(); return this.local ? this.local.channels() : this.json("/channels"); }
  async create(name, fields, owner = "") { await this.ready(); return this.local ? this.local.create(name, fields) : this.json("/channels", { name, fields, owner }); }
  /** A device's write: the new entry's id, or 0. */
  async update(key, fields, status) {
    await this.ready();
    if (this.local) return this.local.update(key, fields, status);
    const q = new URLSearchParams({ api_key: key, ...fields, ...(status ? { status } : {}) });
    return Number(await (await fetch(`${BASE}/update?${q}`, { cache: "no-store" })).text()) || 0;
  }
  async feeds(id, results = 100) { await this.ready(); return this.local ? this.local.feeds(id, results) : this.json(`/channels/${id}/feeds.json?results=${results}`); }
  async remove(id, key) { await this.ready(); return this.local ? this.local.remove(id, key) : this.json(`/channels/${id}/delete`, { api_key: key }); }

  // ------------------------------------------------------------------------------------------ MQTT
  async publish(topic, payload, retain = false) {
    await this.ready();
    if (!topic || /[+#]/.test(topic)) throw new Error("A topic to publish to has no + or #.");
    if (this.local) return this.local.publish(topic, String(payload), retain);
    return this.json("/mqtt/publish", { topic, payload: String(payload), retain });
  }
  /** fn(topic, payload, retained) for each message matching filter; returns the way to stop. */
  subscribe(filter, fn) {
    const s = { filter, fn, fresh: true };
    this.subs.add(s);
    this.restart();
    return () => { this.subs.delete(s); this.restart(); };
  }
  /** Every message (the Cloud view's log). */
  watch(fn) { this.listeners.add(fn); this.restart(); return () => { this.listeners.delete(fn); this.restart(); }; }
  dispatch(topic, payload, retain, onlyFresh) {
    for (const s of [...this.subs]) if ((!onlyFresh || s.fresh) && matches(s.filter, topic)) { try { s.fn(topic, payload, retain); } catch (e) { console.error(e); } }
    if (!onlyFresh) for (const fn of this.listeners) { try { fn(topic, payload, retain); } catch (e) { console.error(e); } }
  }
  /** One long poll for all the filters; started again when they change. */
  async restart() {
    await this.ready();
    if (this.local) { this.local.retainedFor([...this.subs].filter((s) => s.fresh), (s, t, p) => s.fn(t, p, true)); for (const s of this.subs) s.fresh = false; return; }
    const gen = (this.gen = (this.gen || 0) + 1);
    if (this.abort) this.abort.abort();
    const filters = [...new Set([...[...this.subs].map((s) => s.filter), ...(this.listeners.size ? ["#"] : [])])];
    if (!filters.length) return;
    const fresh = [...this.subs].filter((s) => s.fresh);
    if (fresh.length) {             // the retained messages for new subscriptions
      try {
        const r = await this.json(`/mqtt/poll?since=0&topics=${encodeURIComponent(fresh.map((s) => s.filter).join(","))}`);
        if (!this.seq) this.seq = r.seq;
        for (const m of r.messages || []) for (const s of fresh) if (matches(s.filter, m.topic)) s.fn(m.topic, m.payload, true);
      } catch { /* the server may be restarting */ }
      for (const s of fresh) s.fresh = false;
    }
    while (gen === this.gen) {
      this.abort = new AbortController();
      try {
        const r = await fetch(`${BASE}/mqtt/poll?since=${this.seq}&wait=20&topics=${encodeURIComponent(filters.join(","))}`, { cache: "no-store", signal: this.abort.signal });
        const j = await r.json();
        if (gen !== this.gen) return;
        if (j.seq < this.seq) this.seq = 0;
        for (const m of j.messages || []) { this.seq = Math.max(this.seq, m.seq); this.dispatch(m.topic, m.payload, m.retain); }
        this.seq = Math.max(this.seq, j.seq);
      } catch (e) {
        if (gen !== this.gen) return;
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
  }

  // ------------------------------------------------------------------------------------------ a board's HTTP request
  /** Where a board's request goes: the lab cloud's path, or null (no internet in the lab). */
  route(url) {
    let u;
    try { u = new URL(url, "http://lab/"); } catch { return null; }
    const host = u.hostname.toLowerCase();
    const lab = CLOUD_HOSTS.has(host) || host === location.hostname || (this.info && (this.info.hosts || []).includes(host));
    if (!lab) return null;
    let path = u.pathname;
    if (path.startsWith(BASE)) path = path.slice(BASE.length);
    return { path, query: u.search };
  }
  /** method url headers body -> { status, type, body }; status -1: the address cannot be reached. */
  async http(method, url, headers = {}, body = "") {
    if (this.tap) try { this.tap(method, url, body); } catch { /* (a check watching the board's requests) */ }
    await this.ready();
    const r = this.route(url);
    if (!r) return { status: -1, type: "text/plain", body: "", error: `${new URL(url, "http://x/").hostname}: no internet in the lab. The lab cloud answers as api.thingspeak.com (or as the lab server).` };
    if (this.local) return this.local.http(method, r.path, r.query, body);
    try {
      const res = await fetch(BASE + r.path + r.query, method === "GET" || method === "HEAD" ? { cache: "no-store" } : {
        method, body, headers: { "Content-Type": headers["Content-Type"] || headers["content-type"] || "application/x-www-form-urlencoded" },
      });
      return { status: res.status, type: res.headers.get("Content-Type") || "text/plain", body: await res.text() };
    } catch (e) {
      return { status: -1, type: "text/plain", body: "", error: "The lab server did not answer." };
    }
  }
}

// ---------------------------------------------------------------------------------------------- with no lab server
const LS = "foct.iot.cloud";
class LocalCloud {
  constructor(deliver) {
    this.deliver = deliver;
    this.load();
    try {
      this.bc = new BroadcastChannel("foct-iot-mqtt");          // other tabs of the lab in this browser
      this.bc.onmessage = (e) => { const m = e.data; if (m && m.topic) this.deliver(m.topic, m.payload, m.retain); };
    } catch { this.bc = null; }
  }
  load() {
    try { this.s = JSON.parse(localStorage.getItem(LS) || "null"); } catch { this.s = null; }
    if (!this.s || typeof this.s !== "object") this.s = { channels: [], feeds: {}, retained: {} };
  }
  save() { try { localStorage.setItem(LS, JSON.stringify(this.s)); } catch { /* full */ } }
  pub(c) { const { write_key, read_key, ...rest } = c; return rest; }
  channels() { this.load(); return this.s.channels.map((c) => this.pub(c)); }
  create(name, fields) {
    this.load();
    const id = Math.max(0, ...this.s.channels.map((c) => c.id)) + 1;
    const key = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    const t = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    const c = { id, name: String(name || "My channel").slice(0, 60), created_at: t, updated_at: t, last_entry_id: 0, write_key: key(), read_key: key() };
    const f = (Array.isArray(fields) ? fields : String(fields || "").split(",")).map((x) => String(x).trim()).filter(Boolean).slice(0, 8);
    for (let i = 0; i < 8; i++) c["field" + (i + 1)] = f[i] || (i < Math.max(1, f.length) ? `Field ${i + 1}` : "");
    this.s.channels.push(c);
    this.s.feeds[id] = [];
    this.save();
    return { ...c };
  }
  update(key, fields, status) {
    this.load();
    const c = this.s.channels.find((x) => x.write_key === String(key || "").toUpperCase());
    if (!c) return 0;
    const e = {};
    for (let i = 1; i <= 8; i++) { const v = fields["field" + i]; if (v != null && String(v) !== "") e["field" + i] = String(v); }
    if (!Object.keys(e).length && !status) return 0;
    const now = Date.now();
    if (now - (c.lastAt || 0) < 1000) return 0;
    c.lastAt = now;
    c.last_entry_id++;
    c.updated_at = new Date(now).toISOString().replace(/\.\d+Z$/, "Z");
    const feed = (this.s.feeds[c.id] ||= []);
    feed.push({ created_at: c.updated_at, entry_id: c.last_entry_id, ...e, ...(status ? { status } : {}) });
    if (feed.length > 5000) feed.splice(0, feed.length - 5000);
    this.save();
    return c.last_entry_id;
  }
  feeds(id, results) {
    this.load();
    const c = this.s.channels.find((x) => x.id === Number(id));
    if (!c) return -1;
    return { channel: this.pub(c), feeds: (this.s.feeds[c.id] || []).slice(-results) };
  }
  remove(id, key) {
    this.load();
    const c = this.s.channels.find((x) => x.id === Number(id));
    if (!c || c.write_key !== String(key || "").toUpperCase()) return { ok: false };
    this.s.channels = this.s.channels.filter((x) => x !== c);
    delete this.s.feeds[c.id];
    this.save();
    return { ok: true };
  }
  publish(topic, payload, retain) {
    if (retain) { this.load(); if (payload === "") delete this.s.retained[topic]; else this.s.retained[topic] = payload; this.save(); }
    if (this.bc) this.bc.postMessage({ topic, payload, retain });
    setTimeout(() => this.deliver(topic, payload, retain), 0);
    return { seq: 0 };
  }
  retainedFor(subs, fn) {
    this.load();
    for (const s of subs) for (const [t, p] of Object.entries(this.s.retained)) if (matches(s.filter, t)) fn(s, t, p);
  }
  /** ThingSpeak's URLs, answered here. */
  http(method, path, query, body) {
    const q = new URLSearchParams(query);
    if (body && method !== "GET") for (const [k, v] of new URLSearchParams(body)) q.set(k, v);
    const ok = (b, type = "application/json") => ({ status: 200, type, body: typeof b === "string" ? b : JSON.stringify(b) });
    let m;
    if (/^\/update(\.json)?$/.test(path)) {
      const fields = {};
      for (const [k, v] of q) if (/^field\d$/.test(k)) fields[k] = v;
      const n = this.update(q.get("api_key") || q.get("key"), fields, q.get("status"));
      return ok(path.endsWith(".json") ? (n ? { entry_id: n } : 0) : String(n), path.endsWith(".json") ? "application/json" : "text/plain");
    }
    if ((m = /^\/channels\/(\d+)\/feeds(\.json)?$/.exec(path))) return ok(this.feeds(m[1], Number(q.get("results")) || 100));
    if ((m = /^\/channels\/(\d+)\/fields\/(\d)\/last(\.txt)?$/.exec(path))) {
      const f = this.feeds(m[1], 5000);
      if (f === -1) return { status: 404, type: "text/plain", body: "-1" };
      const e = [...f.feeds].reverse().find((x) => x["field" + m[2]] != null);
      return ok(e ? e["field" + m[2]] : "", "text/plain");
    }
    if ((m = /^\/channels\/(\d+)\/fields\/(\d)(\.json)?$/.exec(path))) {
      const f = this.feeds(m[1], Number(q.get("results")) || 100);
      return f === -1 ? { status: 404, type: "text/plain", body: "-1" } : ok({ channel: f.channel, feeds: f.feeds.map((e) => ({ created_at: e.created_at, entry_id: e.entry_id, ["field" + m[2]]: e["field" + m[2]] ?? null })) });
    }
    if ((m = /^\/channels\/(\d+)\/feeds\/last(\.json)?$/.exec(path))) { const f = this.feeds(m[1], 1); return f === -1 ? { status: 404, type: "text/plain", body: "-1" } : ok(f.feeds[0] || {}); }
    return { status: 404, type: "text/plain", body: "Not found" };
  }
}

export const cloud = new Cloud();
