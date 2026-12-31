// Makes Pyrex installable as an app (Edge/Chrome "Install Pyrex"). It caches only the HUD's
// own static files, so the window still opens and says "start the bridge" if the bridge is off.
// Live data (/api/*) is never cached.
const CACHE = "pyrex-hud-v37";
const SHELL = ["/hud.css", "/hud.js", "/core.js", "/core2d.js", "/ws.js", "/ws.css", "/cc-map.js", "/hud-tech.css", "/core-rings.js", "/agentnet.js", "/forge.js", "/forge.css", "/lantern.js", "/lantern.css", "/polish.css", "/icons/lantern.svg", "/sfx.js", "/fold.js", "/books.js", "/presence.js", "/holosign.js", "/brain.js", "/starter.js", "/build.js", "/tour.js", "/calibrate.js", "/boxes.js", "/studio.js", "/m.css", "/m.js", "/m.webmanifest", "/core-rings.js", "/fonts.css", "/icons/pyrex.svg", "/icons/pyrex-192.png", "/manifest.webmanifest"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/preview/") || e.request.method !== "GET") return;   // live data and Studio previews are never cached
  if (url.pathname === "/" || url.pathname === "/index.html" || url.pathname === "/m") {
    e.respondWith(fetch(e.request).catch(() => new Response(
      '<!doctype html><meta charset="utf-8"><title>Pyrex</title><body style="background:#060708;color:#d7dce3;font:16px system-ui;display:grid;place-items:center;height:100vh"><p>Pyrex\'s bridge isn\'t running. Open the <b>Pyrex</b> shortcut on your desktop to start it.</p>',
      { headers: { "Content-Type": "text/html; charset=utf-8" } })));
    return;
  }
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); if (r.ok) caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
