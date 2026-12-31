/* The app shell around index.html: installable, offline after one visit.

   The collection itself never reaches this file — it lives in the URL's #hash, which
   browsers do not send — so one cached shell can open any shared collection. Every
   navigation serves the cached page immediately and refreshes it in the
   background for the next launch; nothing reloads the running page. */

const CACHE = 'pinboard-shell-0ce5a390b0';
const CACHE_PREFIX = 'pinboard-shell-';

const scope = new URL('./', self.location).href;
const INDEX = new URL('./index.html', self.location).href;
const SHELL = [
  INDEX,
  new URL('./manifest.webmanifest', self.location).href,
  new URL('./icons/icon-192.png', self.location).href,
  new URL('./icons/icon-512.png', self.location).href,
  new URL('./icons/icon-maskable-512.png', self.location).href,
  new URL('./icons/apple-touch-icon.png', self.location).href,
];
const SHELL_URLS = new Set(SHELL);

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' })));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE).map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const navigation = request.mode === 'navigate' && url.href.startsWith(scope);
  const direct = url.origin + url.pathname;
  if (!navigation && !SHELL_URLS.has(direct)) return;

  /* Both document routes and shell assets are stored under their canonical URL,
     so a query string or the directory form of the start URL still finds the
     page cached from index.html. */
  const key = navigation ? INDEX : direct;

  const refreshed = (async () => {
    try {
      const response = await fetch(key, { cache: 'no-store' });
      if (!response.ok) return null;
      const cache = await caches.open(CACHE);
      await cache.put(key, response.clone());
      return response;
    } catch {
      return null;
    }
  })();
  event.waitUntil(refreshed);

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(key);
      if (cached) return cached;

      const fresh = await refreshed;
      if (fresh) return fresh;

      return new Response(navigation ? 'This collection is not available offline yet.' : '', {
        status: navigation ? 503 : 504,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    })(),
  );
});
