/* WeekndBinge service worker.
 * - App shell and build assets: cache-first (immutable, hashed filenames).
 * - Pages you've opened: network-first, cached copy offline. Scoped to the signed-in account and
 *   cleared on sign-out (the app posts CLEAR_PRIVATE and deletes these caches).
 * - TMDB artwork: stale-while-revalidate, capped. Only artwork you've already seen is available offline.
 * - API calls are never cached here; the app keeps its own account-scoped offline copy in IndexedDB.
 */
const VERSION = 'v1';
const STATIC = `stub-static-${VERSION}`;
const PAGES = 'stub-pages';
const IMAGES = 'stub-images';
const PRECACHE = ['/offline', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon.svg'];
const MAX_IMAGES = 600;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(STATIC).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('stub-static-') && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'CLEAR_PRIVATE') {
    event.waitUntil(Promise.all([caches.delete(PAGES), caches.delete(IMAGES)]));
  }
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname === 'image.tmdb.org') {
    event.respondWith(
      caches.open(IMAGES).then(async (cache) => {
        const hit = await cache.match(req);
        const fetching = fetch(req)
          .then((res) => {
            if (res.ok || res.type === 'opaque') {
              cache.put(req, res.clone());
              trim(IMAGES, MAX_IMAGES);
            }
            return res;
          })
          .catch(() => hit || Response.error());
        return hit || fetching;
      }),
    );
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return;

  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/') || url.pathname.endsWith('.woff2')) {
    event.respondWith(
      caches.open(STATIC).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  const isRsc = req.headers.get('RSC') === '1' || url.searchParams.has('_rsc');
  if (req.mode === 'navigate' || isRsc) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && !res.redirected && url.pathname !== '/login') {
            const copy = res.clone();
            caches.open(PAGES).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(PAGES);
          const hit = await cache.match(req);
          if (hit) return hit;
          if (isRsc) return Response.error();
          return (await caches.match('/offline')) || new Response('Offline', { status: 503, headers: { 'content-type': 'text/plain' } });
        }),
    );
  }
});
