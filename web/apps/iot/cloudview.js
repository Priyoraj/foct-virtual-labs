// FoCT Virtual Labs - IoT Lab: the Cloud view. Channels (ThingSpeak-style: make one, see its keys, its data as charts),
// MQTT (every message, and a form to publish), and a dashboard of widgets tied to MQTT topics or channel fields:
// values, gauges, charts and lamps that show, and switches, buttons and sliders that send.
import { cloud, matches } from "./cloud.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const KEYS = "foct.iot.mykeys", DASH = "foct.iot.dash";
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full */ } } };
const COLORS = ["#1e88e5", "#e53935", "#43a047", "#fb8c00", "#8e24aa", "#00acc1", "#6d4c41", "#d81b60"];

function chart(canvas, series, dark) {
  const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  if (!r.width) return;
  canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
  const g = canvas.getContext("2d"), W = canvas.width, H = canvas.height;
  g.clearRect(0, 0, W, H);
  const all = series.flatMap((s) => s.values.filter((v) => Number.isFinite(v)));
  g.font = `${10 * dpr}px system-ui, sans-serif`;
  g.fillStyle = dark ? "#9aa0a6" : "#6b7280";
  if (!all.length) { g.fillText("No data yet.", 8 * dpr, 16 * dpr); return; }
  let lo = Math.min(...all), hi = Math.max(...all);
  if (lo === hi) { lo -= 1; hi += 1; }
  const L = 40 * dpr, T = 6 * dpr, B = H - 8 * dpr, R = W - 6 * dpr;
  g.strokeStyle = dark ? "#2c333b" : "#e3e7eb";
  for (let k = 0; k <= 3; k++) { const y = T + (B - T) * k / 3; g.beginPath(); g.moveTo(L, y); g.lineTo(R, y); g.stroke(); g.fillText(+(hi - (hi - lo) * k / 3).toFixed(2) + "", 2 * dpr, y + 3 * dpr); }
  series.forEach((s, i) => {
    g.strokeStyle = s.color || COLORS[i % COLORS.length]; g.lineWidth = 1.6 * dpr; g.beginPath();
    let started = false;
    s.values.forEach((v, k) => { if (!Number.isFinite(v)) return; const x = L + (R - L) * (s.values.length < 2 ? 1 : k / (s.values.length - 1)), y = B - (B - T) * (v - lo) / (hi - lo); if (started) g.lineTo(x, y); else { g.moveTo(x, y); started = true; } });
    g.stroke();
  });
}

export class CloudView {
  constructor(root, lab) {
    this.root = root; this.lab = lab;
    this.tab = "channels"; this.sel = null; this.log = []; this.filter = "#";
    this.dash = store.get(DASH, []);
    this.widgets = [];
    root.innerHTML = `<div class="cv-bar"><span class="cv-mode" id="cvMode">…</span><span class="spacer"></span>
        <div class="cv-tabs"><button data-t="channels" class="on">Channels</button><button data-t="mqtt">MQTT</button><button data-t="dash">Dashboard</button></div></div>
      <div class="cv-body" id="cvBody"></div>`;
    root.querySelector(".cv-tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-t]"); if (b) this.open(b.dataset.t); });
    this.body = root.querySelector("#cvBody");
    cloud.ready().then((mode) => {
      root.querySelector("#cvMode").textContent = mode === "server"
        ? `The lab cloud, on the lab server: shared by the whole lab${cloud.info && cloud.info.broker ? `; MQTT broker on port ${cloud.info.broker}` : ""}.`
        : "The lab cloud, in this browser only (no lab server here).";
    });
    this.stopLog = cloud.watch((topic, payload, retain) => {
      this.log.push({ t: new Date(), topic, payload: String(payload), retain });
      if (this.log.length > 300) this.log.splice(0, 100);
      if (this.visible && this.tab === "mqtt") this.renderLog();
    });
  }
  show() { this.visible = true; this.open(this.tab); }
  hide() { this.visible = false; clearInterval(this.timer); }
  open(t) {
    this.tab = t;
    this.root.querySelectorAll(".cv-tabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === t));
    clearInterval(this.timer);
    for (const w of this.widgets) w.stop && w.stop();
    this.widgets = [];
    if (t === "channels") this.channels();
    else if (t === "mqtt") this.mqtt();
    else this.dashboard();
  }

  // ------------------------------------------------------------------------------------------ channels
  async channels() {
    const list = await cloud.channels().catch(() => []);
    const mine = store.get(KEYS, {});
    if (!Array.isArray(list)) return;
    if (this.sel == null && list.length) this.sel = (list.find((c) => mine[c.id]) || list[list.length - 1]).id;
    this.body.innerHTML = `<div class="cv-row"><select id="cvChan">${list.map((c) => `<option value="${c.id}" ${c.id === this.sel ? "selected" : ""}>#${c.id} ${esc(c.name)}${mine[c.id] ? " (yours)" : ""} · ${c.last_entry_id} entries</option>`).join("")}</select>
        <button class="btn btn-sm" id="cvNew">+ New channel</button></div>
      <form class="cv-new" id="cvNewForm" hidden><input id="cvName" placeholder="Channel name, e.g. Room 3 weather" maxlength="60"><input id="cvFields" placeholder="Fields, e.g. Temperature, Humidity" maxlength="200"><button class="btn btn-sm btn-run" type="submit">Create</button></form>
      <div id="cvChanBody">${list.length ? "" : `<p class="hint">No channels yet. Make one: a board then writes its readings to it, and here they become charts.</p>`}</div>`;
    this.body.querySelector("#cvNew").onclick = () => { const f = this.body.querySelector("#cvNewForm"); f.hidden = !f.hidden; if (!f.hidden) this.body.querySelector("#cvName").focus(); };
    this.body.querySelector("#cvNewForm").onsubmit = async (e) => {
      e.preventDefault();
      const c = await cloud.create(this.body.querySelector("#cvName").value, this.body.querySelector("#cvFields").value.split(",").map((s) => s.trim()).filter(Boolean));
      if (c && c.id) { const m = store.get(KEYS, {}); m[c.id] = { write_key: c.write_key, read_key: c.read_key }; store.set(KEYS, m); this.sel = c.id; }
      this.channels();
    };
    const sel = this.body.querySelector("#cvChan");
    if (sel) sel.onchange = () => { this.sel = Number(sel.value); this.channels(); };
    if (this.sel != null) this.channel(this.sel);
  }
  async channel(id) {
    const box = this.body.querySelector("#cvChanBody");
    const f = await cloud.feeds(id, 100).catch(() => null);
    if (!f || f === -1 || !box) return;
    const c = f.channel, key = store.get(KEYS, {})[id];
    const fields = Array.from({ length: 8 }, (_, i) => [i + 1, c["field" + (i + 1)]]).filter(([, n]) => n);
    const host = location.host;
    box.innerHTML = `<div class="cv-chan">
      <div class="cv-keys">${key ? `<div>Channel <b>${id}</b> · Write key <code class="sel">${esc(key.write_key)}</code> · Read key <code class="sel">${esc(key.read_key)}</code></div>
        <div class="hint">A board writes with <code class="sel">http://api.thingspeak.com/update?api_key=${esc(key.write_key)}&amp;field1=23.5</code> (the lab cloud answers for ThingSpeak), or the lab server's own address <code class="sel">http://${esc(host)}/__cloud/update?api_key=…</code>, which real boards on the lab's network can use too.</div>`
        : `<div>Channel <b>${id}</b>: ${esc(c.name)}. Its keys are in the browser that made it.</div>`}</div>
      <div class="cv-charts">${fields.map(([n, name], i) => `<div class="cv-chart"><div class="cv-ct"><b>${esc(name)}</b> <span>field${n}</span> <em data-last="${n}"></em></div><canvas data-f="${n}"></canvas></div>`).join("")}</div>
      <table class="pins cv-table"><tr><th>#</th><th>Time</th>${fields.map(([n, name]) => `<th>${esc(name)}</th>`).join("")}</tr>
        ${f.feeds.slice(-6).reverse().map((e) => `<tr><td>${e.entry_id}</td><td>${esc(new Date(e.created_at).toLocaleTimeString())}</td>${fields.map(([n]) => `<td>${esc(e["field" + n] ?? "")}</td>`).join("")}</tr>`).join("")}</table></div>`;
    const dark = document.documentElement.dataset.theme === "dark";
    box.querySelectorAll("canvas[data-f]").forEach((cv, i) => {
      const n = cv.dataset.f, vals = f.feeds.map((e) => parseFloat(e["field" + n]));
      chart(cv, [{ values: vals, color: COLORS[i % COLORS.length] }], dark);
      const last = [...f.feeds].reverse().find((e) => e["field" + n] != null);
      box.querySelector(`[data-last="${n}"]`).textContent = last ? `now ${last["field" + n]}` : "";
    });
    clearInterval(this.timer);
    this.timer = setInterval(() => { if (this.visible && this.tab === "channels" && this.sel === id && !this.body.querySelector("#cvNewForm:not([hidden])")) this.channel(id); }, 3000);
  }

  // ------------------------------------------------------------------------------------------ MQTT
  mqtt() {
    this.body.innerHTML = `<form class="cv-row" id="cvPub"><input id="cvTopic" placeholder="Topic, e.g. lab/room3/led" value="${esc(store.get("foct.iot.pubtopic", "lab/test"))}"><input id="cvPayload" placeholder="Message, e.g. ON">
        <label class="cv-ret"><input type="checkbox" id="cvRetain"> retain</label><button class="btn btn-sm btn-run" type="submit">Publish</button></form>
      <div class="cv-row"><label>Show topics <input id="cvFilter" value="${esc(this.filter)}" title="An MQTT filter: + is one level, # all the rest"></label><button class="btn btn-sm" id="cvClear" type="button">Clear</button></div>
      <pre class="i2clog cv-log" id="cvLog"></pre>`;
    this.body.querySelector("#cvPub").onsubmit = async (e) => {
      e.preventDefault();
      const t = this.body.querySelector("#cvTopic").value.trim();
      store.set("foct.iot.pubtopic", t);
      try { await cloud.publish(t, this.body.querySelector("#cvPayload").value, this.body.querySelector("#cvRetain").checked); }
      catch (err) { alert(err.message); }
    };
    this.body.querySelector("#cvFilter").oninput = (e) => { this.filter = e.target.value.trim() || "#"; this.renderLog(); };
    this.body.querySelector("#cvClear").onclick = () => { this.log = []; this.renderLog(); };
    this.renderLog();
  }
  renderLog() {
    const el = this.body.querySelector("#cvLog");
    if (!el) return;
    const f = this.filter, ok = (t) => matches(f, t);
    const rows = this.log.filter((m) => ok(m.topic)).slice(-120);
    el.textContent = rows.length ? rows.map((m) => `${m.t.toLocaleTimeString()}  ${m.topic}${m.retain ? " (retained)" : ""}  ${m.payload}`).join("\n")
      : "No messages yet. Boards publish here, and so does the form above.";
    el.scrollTop = el.scrollHeight;
  }

  // ------------------------------------------------------------------------------------------ the dashboard
  dashboard() {
    this.body.innerHTML = `<div class="cv-row"><button class="btn btn-sm" id="cvAdd">+ Widget</button><span class="hint">Widgets show and send MQTT messages or channel data. They are kept in this browser.</span></div>
      <form class="cv-new cv-wform" id="cvWForm" hidden>
        <select id="wType"><option value="value">Value</option><option value="gauge">Gauge</option><option value="chart">Chart</option><option value="lamp">Lamp</option><option value="switch">Switch</option><option value="button">Button</option><option value="slider">Slider</option></select>
        <input id="wLabel" placeholder="Label, e.g. Temperature">
        <select id="wSrc"><option value="mqtt">MQTT topic</option><option value="field">Channel field</option></select>
        <input id="wTopic" placeholder="Topic, e.g. lab/room3/temp"><input id="wChan" placeholder="Channel #" size="4" hidden><input id="wField" placeholder="Field 1-8" size="4" hidden>
        <input id="wMin" placeholder="Min" size="4" value="0"><input id="wMax" placeholder="Max" size="4" value="100"><input id="wOn" placeholder="On message" size="5" value="ON"><input id="wOff" placeholder="Off message" size="5" value="OFF">
        <button class="btn btn-sm btn-run" type="submit">Add</button></form>
      <div class="cv-dash" id="cvDash"></div>`;
    const form = this.body.querySelector("#cvWForm");
    this.body.querySelector("#cvAdd").onclick = () => { form.hidden = !form.hidden; };
    const src = form.querySelector("#wSrc");
    src.onchange = () => { const field = src.value === "field"; form.querySelector("#wTopic").hidden = field; form.querySelector("#wChan").hidden = !field; form.querySelector("#wField").hidden = !field; };
    form.onsubmit = (e) => {
      e.preventDefault();
      const v = (id) => form.querySelector(id).value.trim();
      const w = { type: v("#wType"), label: v("#wLabel") || v("#wTopic") || `Channel ${v("#wChan")} field ${v("#wField")}`, src: v("#wSrc"), topic: v("#wTopic"), chan: Number(v("#wChan")), field: Number(v("#wField")) || 1, min: Number(v("#wMin")) || 0, max: Number(v("#wMax")) || 100, on: v("#wOn") || "ON", off: v("#wOff") || "OFF" };
      if (w.src === "mqtt" && (!w.topic || (/[+#]/.test(w.topic) && !["value", "chart", "gauge", "lamp"].includes(w.type)))) return alert("Give the widget a topic (a control needs one with no + or #).");
      this.dash.push(w); store.set(DASH, this.dash); form.hidden = true; this.dashboard();
    };
    const box = this.body.querySelector("#cvDash");
    if (!this.dash.length) box.innerHTML = `<p class="hint">No widgets yet. Add a gauge for a sensor's topic, or a switch that sends ON and OFF to a board.</p>`;
    this.dash.forEach((w, i) => this.widget(box, w, i));
  }
  widget(box, w, i) {
    const el = document.createElement("div");
    el.className = "cv-w";
    el.innerHTML = `<div class="cv-wh"><b>${esc(w.label)}</b><button title="Remove" class="cv-x">&times;</button></div><div class="cv-wb"></div><div class="cv-ws">${esc(w.src === "mqtt" ? w.topic : `channel ${w.chan}, field ${w.field}`)}</div>`;
    box.appendChild(el);
    el.querySelector(".cv-x").onclick = () => { this.dash.splice(i, 1); store.set(DASH, this.dash); this.dashboard(); };
    const body = el.querySelector(".cv-wb");
    const send = (val) => (w.src === "mqtt" ? cloud.publish(w.topic, val, true) : Promise.resolve()).catch((e) => alert(e.message));
    const hist = [];
    const show = (val) => {
      const n = parseFloat(val);
      if (w.type === "value") body.innerHTML = `<div class="cv-big">${esc(val)}</div>`;
      else if (w.type === "gauge") {
        const k = Math.max(0, Math.min(1, ((Number.isFinite(n) ? n : 0) - w.min) / ((w.max - w.min) || 1))), a = Math.PI * (1 - k);
        body.innerHTML = `<svg viewBox="0 0 120 70" class="cv-gauge"><path d="M10 64a50 50 0 0 1 100 0" stroke="var(--border-strong)" stroke-width="10" fill="none"/>
          <path d="M10 64a50 50 0 0 1 ${(60 + 50 * Math.cos(a) - 10).toFixed(1)} ${(-50 * Math.sin(a)).toFixed(1)}" stroke="var(--accent)" stroke-width="10" fill="none"/><text x="60" y="60" text-anchor="middle" font-size="16" fill="currentColor">${esc(val)}</text></svg>`;
      } else if (w.type === "chart") {
        if (Number.isFinite(n)) { hist.push(n); if (hist.length > 60) hist.shift(); }
        if (!body.querySelector("canvas")) body.innerHTML = "<canvas></canvas>";
        chart(body.querySelector("canvas"), [{ values: hist }], document.documentElement.dataset.theme === "dark");
      } else if (w.type === "lamp") {
        const on = String(val).trim().toUpperCase() === String(w.on).toUpperCase() || n > 0;
        body.innerHTML = `<div class="cv-lamp ${on ? "on" : ""}"></div>`;
      } else if (w.type === "switch") {
        const cb = body.querySelector("input");
        if (cb) cb.checked = String(val).trim().toUpperCase() === String(w.on).toUpperCase();
      } else if (w.type === "slider") {
        const r = body.querySelector("input");
        if (r && document.activeElement !== r && Number.isFinite(n)) r.value = n;
      }
    };
    if (w.type === "switch") { body.innerHTML = `<label class="cv-switch"><input type="checkbox"><span></span></label>`; body.querySelector("input").onchange = (e) => send(e.target.checked ? w.on : w.off); }
    if (w.type === "button") { body.innerHTML = `<button class="btn btn-run">${esc(w.on)}</button>`; body.querySelector("button").onclick = () => send(w.on); }
    if (w.type === "slider") { body.innerHTML = `<input type="range" min="${w.min}" max="${w.max}" value="${w.min}"><output></output>`; const r = body.querySelector("input"); r.onchange = () => send(r.value); r.oninput = () => { body.querySelector("output").textContent = r.value; }; }
    if (["value", "gauge", "chart", "lamp"].includes(w.type)) show("–");
    if (w.src === "mqtt") w.stop = cloud.subscribe(w.topic, (t, p) => show(p));
    else {
      const tick = async () => { const f = await cloud.feeds(w.chan, 60).catch(() => null); if (!f || f === -1) return; if (w.type === "chart") { hist.length = 0; for (const e of f.feeds) { const n = parseFloat(e["field" + w.field]); if (Number.isFinite(n)) hist.push(n); } show(NaN); } else { const e = [...f.feeds].reverse().find((x) => x["field" + w.field] != null); if (e) show(e["field" + w.field]); } };
      tick();
      const t = setInterval(tick, 3000);
      w.stop = () => clearInterval(t);
    }
    this.widgets.push(w);
  }
}

