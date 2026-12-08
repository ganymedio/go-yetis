const CACHE = "go-yetis-v2";
const SHELL = ["/", "/manifest.webmanifest", "/favicon.png", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  event.respondWith(fromNetwork(request, url));
});

function keep(url, request) {
  if (request.mode === "navigate") return true;
  if (url.pathname === "/manifest.webmanifest" || url.pathname === "/favicon.png") return true;
  if (url.pathname.startsWith("/icons/")) return true;
  if (url.pathname.startsWith("/_next/static/")) return true;
  return false;
}

async function fromNetwork(request, url) {
  try {
    const response = await fetch(request);
    if (response.ok && response.type === "basic" && keep(url, request)) {
      const cache = await caches.open(CACHE);
      await cache.put(request, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request);
    if (cached) return cached;
    if (request.mode === "navigate") {
      const home = await caches.match("/");
      if (home) return home;
    }
    throw error;
  }
}
