/*
 * web/sw.js - the service worker: makes the game installable and playable with NO internet (PWA)
 * ----------------------------------------------------------------------------------------
 * WHY: after the first visit the browser keeps a copy of every game file, so the game opens offline.
 * HOW: on install it downloads every file listed in precache.json (made by tools/make-precache.js).
 *      Afterwards: files are served from the cache first (fast, offline) and refreshed in the
 *      background. The multiplayer connection (WebSocket) and /api calls are never cached.
 * IMPROVE: show an "update available" button when CACHE changes; bump CACHE on every release.
 */
const CACHE = 'crystal-realms-v0.6.3';
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    let list = ['./', 'index.html', 'manifest.webmanifest'];
    try { list = list.concat(await (await fetch('precache.json', { cache: 'no-cache' })).json()); } catch (err) { /* offline install: runtime caching still works */ }
    await Promise.all([...new Set(list)].map((u) => c.add(u).catch(() => {})));
    self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k); await self.clients.claim(); })());
});
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api')) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r).then((res) => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => null);
    return hit || (await net) || new Response('Offline', { status: 503 });
  })());
});
