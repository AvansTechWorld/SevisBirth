// public/sw.js
// Offline-capable service worker. The app shell is cached so a Community Health
// Worker can open SevisBirth with no signal; registration data lives in the
// page's outbox and syncs when connectivity returns.
//
// Strategy: NETWORK-FIRST for the shell (html/css/js) so code updates always
// land the moment you're online — no stale-cache trap — with a cache fallback
// for offline. API + auth are never cached (the outbox is the offline net).
const CACHE = 'sevisbirth-v14';
const SHELL = ['/', '/assets/styles.css', '/assets/app.js', '/icon.svg', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/') || url.pathname.startsWith('/registrar') || url.pathname === '/healthz') {
    return; // always live
  }
  // Network-first: fetch fresh, update cache, fall back to cache when offline.
  event.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp && resp.ok && resp.type === 'basic') {
          const clone = resp.clone();
          caches.open(CACHE).then((c) => c.put(req, clone));
        }
        return resp;
      })
      .catch(() => caches.match(req).then((cached) => cached || caches.match('/')))
  );
});
