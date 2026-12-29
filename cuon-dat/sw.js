// Service worker: chạy offline sau lần mở đầu tiên. Ưu tiên mạng (luôn có bản mới khi online), rơi về cache khi mất mạng.
const VERSION = 'cuon-dat-2026-12-29-4';
const ASSETS = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'js/main.js', 'js/world.js', 'js/audio.js', 'js/config.js', 'js/fx.js', 'js/hand.js',
  'vendor/three.module.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r).then(res => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(r, copy)); } return res; })
    .catch(() => caches.match(r).then(m => m || caches.match('index.html'))));
});
