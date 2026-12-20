// Pulijala Games offline cache, so the games open from the home screen even without internet.
// Pages: network first (new versions arrive as soon as you're online), cache when offline.
// Everything else: cache first, refreshed in the background.
// Bump VERSION whenever the PRECACHE list changes. tests/sw.test.js checks the list covers every file.
const VERSION = 'pulijala-v1';

const PRECACHE = [
  './', 'index.html', 'hub.css', 'hub.js', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'shared/brand.css', 'shared/brand.js',
  'dress-up/', 'dress-up/index.html', 'dress-up/style.css',
  'dress-up/js/catalog.js', 'dress-up/js/characters.js', 'dress-up/js/drag.js', 'dress-up/js/fx.js',
  'dress-up/js/main.js', 'dress-up/js/outfit.js', 'dress-up/js/storage.js',
  'color-me/', 'color-me/index.html', 'color-me/style.css',
  'color-me/js/app.js', 'color-me/js/fills.js', 'color-me/js/pages.js',
  'story/', 'story/index.html', 'story/style.css',
  'story/js/player.js', 'story/js/engine-art.js', 'story/js/engine-fallback.js', 'story/js/engine-store.js',
  'story/js/lullaby.js', 'story/js/scenery.js', 'story/js/stories.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  const keep = (res) => {
    if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
    return res;
  };
  if (req.mode === 'navigate') {
    // ignoreSearch so "story/#play=…" style visits still find the cached page
    event.respondWith(fetch(req).then(keep).catch(() => caches.match(req, { ignoreSearch: true })
      .then((hit) => hit || caches.match('./'))));
    return;
  }
  event.respondWith(caches.match(req).then((hit) => {
    const fresh = fetch(req).then(keep).catch(() => hit);
    return hit || fresh;
  }));
});
