// Offline support: the app shell is cached so past lessons stay readable
// without a connection. Only same-origin GET requests are handled; calls to
// the AI always go to the network.
const CACHE = 'autobabbel-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const response = await fetch('./', { cache: 'no-cache' });
      const html = await response.clone().text();
      await cache.put('./', response);
      // Precache what the page needs to start, read from the built HTML.
      const assets = [...html.matchAll(/(?:src|href)="(\.\/[^"]+\.(?:js|css|svg|png|webmanifest))"/g)].map((m) => m[1]);
      await cache.addAll([...new Set(assets)]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Network first so a new version is picked up; cached shell when offline.
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const response = await fetch(request);
          if (response.ok) await cache.put('./', response.clone());
          return response;
        } catch {
          return (await cache.match('./')) ?? Response.error();
        }
      })(),
    );
    return;
  }

  // Built assets have hashed names: serve from cache, refresh in the background.
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // Hashed names identify the content, so request headers (Vary) are irrelevant.
      const cached = await cache.match(request, { ignoreVary: true });
      const network = fetch(request)
        .then((response) => {
          if (response.status === 200) void cache.put(request, response.clone());
          return response;
        })
        .catch(() => undefined);
      return cached ?? (await network) ?? Response.error();
    })(),
  );
});
