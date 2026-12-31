// FoCT Virtual Labs: draw.io comes from the lab server, so its offline service worker is not used (PreConfig.js). That
// one kept a copy of draw.io's page, without the exam mode that the server adds to pages. This file takes the place of
// one that a PC still has: it removes its copies and then itself, and the page comes from the server again.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (/^(workbox|drawio)/.test(key) && key.includes(self.registration.scope)) await caches.delete(key);
  }
  await self.registration.unregister();
  for (const client of await self.clients.matchAll({ type: "window" })) client.navigate(client.url);
})()));
