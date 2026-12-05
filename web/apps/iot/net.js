// FoCT Virtual Labs - IoT Lab: the network a board's Wi-Fi reaches. A board opens TCP connections and sends bytes, as
// it would on the internet: to port 80 of the lab cloud (an HTTP request, answered by cloud.js), or to an MQTT broker
// (MQTT's packets, which this file speaks with the lab's broker). A board may also run a web server: the lab's
// "Web page" view connects to it and shows what it sends back.
import { cloud } from "./cloud.js";

const enc = new TextEncoder(), dec = new TextDecoder();
const STATUS = { 200: "OK", 201: "Created", 204: "No Content", 301: "Moved Permanently", 302: "Found", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 500: "Internal Server Error", 503: "Service Unavailable" };

/** One end of a TCP connection, as the board sees it. */
export class Socket {
  constructor(id, host, port) {
    this.id = id; this.host = host; this.port = port;
    this.inbox = [];          // bytes waiting for the board to read
    this.open = true;         // the board's side
    this.peerOpen = true;     // the other side (it closes after an HTTP answer)
    this.session = null;
  }
  get available() { return this.inbox.length; }
  get connected() { return this.open && (this.peerOpen || this.inbox.length > 0); }
  read(n = Infinity) { return this.inbox.splice(0, Math.min(n, this.inbox.length)); }
  write(bytes) { if (this.open && this.peerOpen && this.session) this.session.feed(bytes); return bytes.length; }
  push(bytes) { for (const b of bytes) this.inbox.push(b); if (this.onData) this.onData(); }
  close() { if (!this.open) return; this.open = false; if (this.session && this.session.end) this.session.end(); if (this.onClose) this.onClose(); }
  peerClose() { this.peerOpen = false; if (this.onPeerClose) this.onPeerClose(); }
}

// ---------------------------------------------------------------------------------------------- HTTP to the lab cloud
class HttpClient {
  constructor(sock, log) { this.sock = sock; this.log = log; this.buf = []; this.busy = false; }
  feed(bytes) { for (const b of bytes) this.buf.push(b); this.try(); }
  async try() {
    if (this.busy) return;
    const text = dec.decode(new Uint8Array(this.buf));
    const end = text.indexOf("\r\n\r\n") >= 0 ? text.indexOf("\r\n\r\n") + 4 : text.indexOf("\n\n") >= 0 ? text.indexOf("\n\n") + 2 : -1;
    if (end < 0) return;
    const head = text.slice(0, end).split(/\r?\n/);
    const [method, target] = head[0].split(" ");
    const headers = {};
    for (const line of head.slice(1)) { const i = line.indexOf(":"); if (i > 0) headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim(); }
    const len = Number(headers["content-length"] || 0);
    const bodyBytes = enc.encode(text).length - enc.encode(text.slice(0, end)).length;
    if (bodyBytes < len) return;
    this.busy = true;
    const body = text.slice(end, end + len);
    this.buf = [];
    const host = (headers.host || this.sock.host).split(":")[0];
    const url = /^https?:\/\//.test(target) ? target : `http://${host}${target || "/"}`;
    const r = await cloud.http((method || "GET").toUpperCase(), url, headers, body);
    if (this.log) this.log(`HTTP ${method} ${url} -> ${r.status}`);
    const answer = r.status < 0 ? "" : `HTTP/1.1 ${r.status} ${STATUS[r.status] || ""}\r\nContent-Type: ${r.type}\r\nContent-Length: ${enc.encode(r.body).length}\r\nConnection: close\r\n\r\n${r.body}`;
    this.sock.push(enc.encode(answer));
    setTimeout(() => this.sock.peerClose(), 30);
  }
}

// ---------------------------------------------------------------------------------------------- MQTT with the lab's broker
const rl = (n) => { const out = []; do { let b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; out.push(b); } while (n); return out; };
const str = (s) => { const b = [...enc.encode(s)]; return [b.length >> 8, b.length & 255, ...b]; };
export function publishPacket(topic, payload, retain) {
  const body = [...str(topic), ...enc.encode(payload)];
  return [0x30 | (retain ? 1 : 0), ...rl(body.length), ...body];
}
class MqttClient {
  constructor(sock, log) { this.sock = sock; this.log = log; this.buf = []; this.subs = new Map(); this.connected = false; }
  feed(bytes) {
    for (const b of bytes) this.buf.push(b);
    for (;;) {                                   // whole packets only
      if (this.buf.length < 2) return;
      let n = 0, mult = 1, i = 1;
      for (; i < 5; i++) { const b = this.buf[i]; if (b === undefined) return; n += (b & 127) * mult; mult *= 128; if (!(b & 128)) break; }
      if (this.buf.length < i + 1 + n) return;
      const type = this.buf[0] >> 4, flags = this.buf[0] & 15, body = this.buf.slice(i + 1, i + 1 + n);
      this.buf.splice(0, i + 1 + n);
      this.packet(type, flags, body);
    }
  }
  packet(type, flags, b) {
    const u16 = (k) => (b[k] << 8) | b[k + 1];
    const text = (k, n) => dec.decode(new Uint8Array(b.slice(k, k + n)));
    if (type === 1) {                            // CONNECT
      const pn = u16(0), cid = text(10 + pn, u16(8 + pn));
      this.connected = true;
      this.log && this.log(`MQTT connected as "${cid}" to the lab's broker`);
      this.sock.push([0x20, 2, 0, 0]);
    } else if (type === 3) {                     // PUBLISH
      const qos = (flags >> 1) & 3, tl = u16(0), topic = text(2, tl);
      let pos = 2 + tl;
      const pid = qos ? b.slice(pos, pos + 2) : null;
      if (qos) pos += 2;
      cloud.publish(topic, text(pos, b.length - pos), !!(flags & 1)).catch(() => {});
      if (qos === 1) this.sock.push([0x40, 2, ...pid]);
    } else if (type === 8) {                     // SUBSCRIBE
      const pid = b.slice(0, 2), granted = [];
      let pos = 2;
      while (pos < b.length) {
        const fl = u16(pos), f = text(pos + 2, fl);
        pos += 3 + fl;
        if (!this.subs.has(f)) this.subs.set(f, cloud.subscribe(f, (t, p, r) => { if (this.sock.open) this.sock.push(publishPacket(t, p, r)); }));
        granted.push(0);
      }
      this.sock.push([0x90, 2 + granted.length, ...pid, ...granted]);
    } else if (type === 10) {                    // UNSUBSCRIBE
      const pid = b.slice(0, 2);
      let pos = 2;
      while (pos < b.length) { const fl = u16(pos), f = text(pos + 2, fl); pos += 2 + fl; const stop = this.subs.get(f); if (stop) stop(); this.subs.delete(f); }
      this.sock.push([0xb0, 2, ...pid]);
    } else if (type === 12) this.sock.push([0xd0, 0]);   // PINGREQ
    else if (type === 14) this.end();                     // DISCONNECT
  }
  end() { for (const stop of this.subs.values()) stop(); this.subs.clear(); }
}

// ---------------------------------------------------------------------------------------------- the network
export class Net {
  constructor() {
    this.next = 1;
    this.servers = new Map();       // port -> { accept: [], board }
    this.ip = "192.168.1." + (100 + Math.floor(Math.random() * 100));
    this.log = null;                // fn(text): what the network did, for the Serial Monitor's notes
  }
  /** A board connects: a Socket, or null when nothing answers there (no internet in the lab). */
  connect(host, port) {
    host = String(host || "").trim().toLowerCase();
    const sock = new Socket(this.next++, host, port);
    if (port === 1883 || port === 1884) {
      if (this.log) this.log(`MQTT: ${host}:${port} is the lab's broker here (the lab has no internet).`);
      sock.session = new MqttClient(sock, this.log);
      return sock;
    }
    if (cloud.route(`http://${host}/`)) { sock.session = new HttpClient(sock, this.log); return sock; }
    return null;
  }

  // ------------------------------------------------------------------------------------------ a board's own web server
  listen(port) { if (!this.servers.has(port)) this.servers.set(port, { waiting: [] }); }
  unlisten(port) { this.servers.delete(port); }
  unlistenAll() { this.servers.clear(); }
  /** The board's server takes the next visitor (a Socket with the request in it), or null. */
  accept(port) { const s = this.servers.get(port); return s && s.waiting.length ? s.waiting.shift() : null; }
  get serving() { return [...this.servers.keys()]; }
  /** The Web page view visits the board: { status, type, body }, or null when no server answers. */
  request(port, method, path, body = "") {
    const srv = this.servers.get(port);
    if (!srv) return Promise.resolve(null);
    const sock = new Socket(this.next++, "browser", port);
    const req = `${method} ${path} HTTP/1.1\r\nHost: ${this.ip}\r\nUser-Agent: FoCT-Lab-Browser\r\nConnection: close\r\n` +
      (body ? `Content-Type: application/x-www-form-urlencoded\r\nContent-Length: ${enc.encode(body).length}\r\n` : "") + `\r\n${body}`;
    sock.push(enc.encode(req));
    srv.waiting.push(sock);
    return new Promise((resolve) => {
      const out = [];
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const text = dec.decode(new Uint8Array(out));
        const end = text.indexOf("\r\n\r\n") >= 0 ? text.indexOf("\r\n\r\n") : text.indexOf("\n\n");
        if (!/^HTTP\/1\.[01] \d{3}/.test(text) || end < 0) return resolve({ status: out.length ? 200 : 502, type: "text/html", body: text, raw: true });
        const head = text.slice(0, end).split(/\r?\n/), status = Number(head[0].split(" ")[1]);
        const headers = {};
        for (const l of head.slice(1)) { const i = l.indexOf(":"); if (i > 0) headers[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); }
        resolve({ status, type: headers["content-type"] || "text/html", body: text.slice(end + (text[end] === "\r" ? 4 : 2)), headers });
      };
      const timer = setTimeout(() => { if (!done) { done = true; resolve({ status: 504, type: "text/plain", body: out.length ? dec.decode(new Uint8Array(out)) : "", timeout: true }); } }, 15000);
      // what the board writes to this connection comes to the view; it ends when the board closes it, or when
      // a whole answer (Content-Length) has come
      sock.session = {
        feed: (bytes) => {
          for (const b of bytes) out.push(b);
          const t = dec.decode(new Uint8Array(out)), e = t.indexOf("\r\n\r\n"), m = /content-length:\s*(\d+)/i.exec(t.slice(0, Math.max(0, e)));
          if (e >= 0 && m && enc.encode(t).length - enc.encode(t.slice(0, e + 4)).length >= Number(m[1])) finish();
        },
        end: finish,
      };
    });
  }
}

export const net = new Net();
