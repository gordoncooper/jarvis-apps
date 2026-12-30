const CACHE = "basket";
const KEEP = ["/", "/app.js", "/away.js", "/page.css", "/icon.svg", "/icon.png", "/manifest.webmanifest"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(KEEP)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(event.request);
      if (cached) {
        fetch(event.request)
          .then((r) => {
            if (r.ok) cache.put(event.request, r.clone());
          })
          .catch(() => {});
        return cached;
      }
      const r = await fetch(event.request);
      if (r.ok) cache.put(event.request, r.clone());
      return r;
    }),
  );
});