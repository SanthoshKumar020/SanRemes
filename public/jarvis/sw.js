// Shell cache only; API responses are never cached (live agent state).
const CACHE = "jarvis-shell-v1";
self.addEventListener("install", (e) => e.waitUntil(
  caches.open(CACHE).then((c) => c.addAll(["/jarvis/", "/jarvis/app.js", "/jarvis/app.css"]))));
self.addEventListener("fetch", (e) => {
  if (new URL(e.request.url).pathname.startsWith("/api/")) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
