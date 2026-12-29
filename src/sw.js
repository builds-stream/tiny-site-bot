// Copied to the site root as tsb-sw.js. Caches only the bot's own files and its library.
const CACHE = 'tsb-v2';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('tsb-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()),
));

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const own = url.origin === location.origin && url.pathname.includes('/tiny-site-bot/');
  const lib = url.hostname === 'cdn.jsdelivr.net' && /(transformers|onnxruntime)/.test(url.pathname);
  if (!own && !lib) return; // everything else on your site is untouched

  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(e.request);
    const fresh = () => fetch(e.request).then(res => {
      if (res.ok) e.waitUntil(cache.put(e.request, res.clone()));
      return res;
    });
    if (!hit) return fresh();
    // Versioned CDN files never change. Your own files refresh in the background.
    if (own) e.waitUntil(fresh().catch(() => {}));
    return hit;
  }));
});
