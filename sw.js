// Hält die App selbst offline bereit. Netz geht immer vor, der Speicher ist nur der Ersatz.
const LAGER = 'cavecast-1';
const DATEIEN = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'img/splash.jpg', 'img/icon-192.png',
  'js/marke.js', 'js/store.js', 'js/splash.js', 'js/feeds.js', 'js/downloads.js', 'js/assistent.js', 'js/player.js', 'js/cast.js', 'js/app.js',
  'lang/de.js', 'lang/en.js', 'vermittler/worker.js'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(LAGER).then(c => c.addAll(DATEIEN)));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request)
    .then(antwort => {
      if (antwort.status === 200) {
        const kopie = antwort.clone();
        caches.open(LAGER).then(c => c.put(url.pathname, kopie));
      }
      return antwort;
    })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
