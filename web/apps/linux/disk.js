// FoCT Virtual Labs - Linux Lab: the machine's virtual disks. A disk is as large as it says, but only the parts Linux
// has written take memory. The changed parts are kept in this browser (IndexedDB, machine.js), so the machine is the
// same after the page is closed and opened again.
export const CHUNK = 65536;

function empty(bytes) {
  for (let i = 0; i < bytes.length; i++) if (bytes[i]) return false;
  return true;
}

export class Disk {                 // the buffer object v86's hda and hdb take
  constructor(name, size) {
    this.name = name;
    this.byteLength = size;
    this.chunks = new Map();        // chunk number -> Uint8Array(CHUNK)
    this.dirty = new Set();         // the chunks written since the last save
    this.onload = this.onprogress = undefined;
  }

  load() { if (this.onload) this.onload({}); }
  get(start, len, done) { done(this.read(start, len)); }
  get_and_cache(start, len, done) { done(this.read(start, len)); }
  get_from_cache(start, len) { return this.read(start, len); }
  set(start, data, done) { this.write(start, data); done(); }
  get_buffer(done) { done(); }
  get_state() { return [this.byteLength]; }      // (a snapshot of Linux keeps the disks itself, see machine.js)
  set_state() {}

  read(start, len) {
    const out = new Uint8Array(len);
    for (let at = 0; at < len;) {
      const n = Math.floor((start + at) / CHUNK), off = (start + at) % CHUNK, take = Math.min(CHUNK - off, len - at);
      const c = this.chunks.get(n);
      if (c) out.set(c.subarray(off, off + take), at);
      at += take;
    }
    return out;
  }

  write(start, data) {
    for (let at = 0; at < data.length;) {
      const n = Math.floor((start + at) / CHUNK), off = (start + at) % CHUNK, take = Math.min(CHUNK - off, data.length - at);
      const part = data.subarray(at, at + take);
      at += take;
      let c = this.chunks.get(n);
      if (!c) {
        if (empty(part)) continue;               // zeros over a part never written: still zeros
        c = new Uint8Array(CHUNK);
        this.chunks.set(n, c);
      }
      c.set(part, off);
      this.dirty.add(n);
    }
  }

  get used() { return this.chunks.size * CHUNK; }
}
