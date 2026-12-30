// Full Java 21 in the online demo. Its threads share memory, and browsers allow that only in pages that are
// "cross-origin isolated", which takes two headers. The lab server sends them (server/serve.py), GitHub Pages cannot.
// This script has two parts: pages load it to install it, and as a service worker it adds the headers.
if (typeof window === "undefined") {
  addEventListener("install", () => skipWaiting());
  addEventListener("fetch", (e) => {
    if (e.request.mode !== "navigate" && e.request.destination !== "worker") return;     // pages and workers need them
    e.respondWith(fetch(e.request).then((r) => {
      if (!r.ok) return r;                      // "not found", or on to another address
      const headers = new Headers(r.headers);
      headers.set("Cross-Origin-Opener-Policy", "same-origin");
      headers.set("Cross-Origin-Embedder-Policy", "require-corp");
      return new Response(r.body, { status: r.status, statusText: r.statusText, headers });
    }));
  });
} else {
  (() => {
    // Phones and tablets keep Java's basic mode: the full runtime is a download of 50 MB and needs a lot of memory
    const phone = /Android|iPhone|iPad|Mobile/.test(navigator.userAgent)
      || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);                // an iPad says it is a Mac
    window.foctFullJava = !phone && "serviceWorker" in navigator;                          // for the start page
    if (!window.foctFullJava || window.crossOriginIsolated) return;

    // For the code lab and for the frame that Java runs in, not for the whole site: Jupyter and draw.io have service
    // workers of their own, and Jupyter takes any that it finds on its page for its own.
    const me = document.currentScript.src;
    const installed = Promise.all(["apps/code/", "runtimes/javabox/"].map(async (folder) => {
      const r = await navigator.serviceWorker.register(me, { scope: new URL(folder, me).href });
      const worker = r.active || r.waiting || r.installing;
      while (worker.state !== "activated") {
        await new Promise((next) => worker.addEventListener("statechange", next, { once: true }));
      }
    }));
    const asked = new URLSearchParams(location.search);
    if (asked.get("lang") !== "java" || asked.get("engine") === "basic") return void installed.catch(() => {});

    // Java, and this page came without the headers: once more, now that the service worker is there. Only once, so a
    // browser in which it does not help goes on in basic mode.
    const KEY = "foct.demo.isolate";
    let last;
    try { last = +sessionStorage.getItem(KEY) || 0; } catch { return void installed.catch(() => {}); }
    if (Date.now() - last < 20000) return void installed.catch(() => {});
    window.stop();
    const again = () => { sessionStorage.setItem(KEY, Date.now()); location.reload(); };
    installed.then(again, again);
    setTimeout(again, 8000);
  })();
}
