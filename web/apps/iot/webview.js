// FoCT Virtual Labs - IoT Lab: the Web page view, a small browser for the board's own web server (an ESP32's
// WebServer, an ESP-01's AT+CIPSERVER, a Raspberry Pi's Flask app). It shows the page the board sends; its links and
// forms go back to the board. Scripts in the page do not run; a <meta http-equiv="refresh"> does.
import { net } from "./net.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export class WebView {
  constructor(root, lab) {
    this.root = root; this.lab = lab; this.path = "/"; this.port = 80;
    root.innerHTML = `<form class="wv-bar"><span class="wv-host" id="wvHost">http://…</span><input id="wvPath" value="/" aria-label="Page on the board" autocomplete="off">
        <button class="btn btn-sm btn-run" type="submit">Go</button><button class="btn btn-sm" type="button" id="wvReload" title="Load the page again">&#8635;</button><span class="wv-st" id="wvSt"></span></form>
      <iframe class="wv-frame" id="wvFrame" sandbox="allow-same-origin allow-forms" title="The board's web page"></iframe>`;
    this.frame = root.querySelector("#wvFrame");
    root.querySelector("form").onsubmit = (e) => { e.preventDefault(); this.go(root.querySelector("#wvPath").value || "/"); };
    root.querySelector("#wvReload").onclick = () => this.go(this.path);
  }
  show() { this.visible = true; this.root.querySelector("#wvHost").textContent = `http://${net.ip}`; this.go(this.path); }
  hide() { this.visible = false; clearTimeout(this.refresh); }
  blank(text) {
    this.frame.srcdoc = `<body style="font:14px system-ui;color:#555;margin:2rem">${text}</body>`;
  }
  async go(path, method = "GET", body = "") {
    clearTimeout(this.refresh);
    if (!/^\//.test(path)) path = "/" + path;
    this.path = path;
    this.root.querySelector("#wvPath").value = path;
    const st = this.root.querySelector("#wvSt");
    if (!this.lab.running) { st.textContent = ""; return this.blank("Run a program with a web server on the board (an ESP32's <code>WebServer</code>, an ESP-01's <code>AT+CIPSERVER</code>, a Raspberry Pi's Flask), then visit it here."); }
    const ports = net.serving;
    if (!ports.length) { st.textContent = "no web server"; return this.blank("The board has no web server running (yet). Once its program calls <code>server.begin()</code>, its page shows here."); }
    const port = ports.includes(this.port) ? this.port : ports[0];
    st.textContent = "loading…";
    const t0 = performance.now();
    const r = await net.request(port, method, path, body);
    if (!this.visible) return;
    if (!r) { st.textContent = "no answer"; return this.blank("Nothing answered on that port."); }
    st.textContent = r.timeout ? "the board did not answer in 15 s" : `${r.status} · ${Math.round(performance.now() - t0)} ms`;
    const html = /html/i.test(r.type || "") || /<\w+/.test(r.body) ? r.body : `<pre>${esc(r.body)}</pre>`;
    this.frame.srcdoc = html;
    this.frame.onload = () => this.hook();
    const m = /<meta[^>]+http-equiv=["']?refresh["']?[^>]*content=["']?(\d+)/i.exec(html);
    if (m) this.refresh = setTimeout(() => { if (this.visible) this.go(this.path); }, Math.max(1, Number(m[1])) * 1000);
  }
  /** Links and forms in the page go to the board. */
  hook() {
    const doc = this.frame.contentDocument;
    if (!doc) return;
    const local = (href) => {
      try {
        const u = new URL(href, `http://${net.ip}${this.path}`);
        return u.hostname === net.ip || u.hostname === "about" || !/^https?:$/.test(u.protocol) ? u.pathname + u.search : null;
      } catch { return null; }
    };
    doc.addEventListener("click", (e) => {
      const a = e.target.closest && e.target.closest("a[href]");
      if (!a) return;
      e.preventDefault();
      const p = local(a.getAttribute("href"));
      if (p != null) this.go(p);
    });
    doc.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = e.target, data = new URLSearchParams(new FormData(f)).toString();
      const action = local(f.getAttribute("action") || this.path) || this.path;
      if ((f.method || "get").toLowerCase() === "post") this.go(action.split("?")[0], "POST", data);
      else this.go(action.split("?")[0] + (data ? "?" + data : ""));
    });
  }
}
