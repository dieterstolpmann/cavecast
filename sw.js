// Hält die App selbst offline bereit. Netz geht immer vor, der Speicher ist nur der Ersatz.
const LAGER = 'cavecast-1109';
const DATEIEN = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'img/icon-512.png', 'img/icon-192.png',
  'img/icon-web-192.png', 'img/icon-web-512.png', 'img/icon-web-maskable-512.png',
  'js/umzug.js', 'js/marke.js', 'js/geruest.js', 'THIRD-PARTY-NOTICES.txt', 'js/store.js', 'js/splash.js', 'js/feeds.js', 'js/notizen.js', 'js/suche.js', 'js/downloads.js', 'js/playlisten.js', 'js/assistent.js', 'js/player.js', 'js/cast.js', 'js/cast_apk.js', 'js/sicherung.js', 'js/sync.js', 'js/app.js',
  'lang/de.js', 'lang/en.js', 'vermittler/worker.js'];

self.addEventListener('install', e => {
  self.skipWaiting();
  // 'reload': beim Update nie alte Dateien aus dem Browser-Zwischenspeicher übernehmen.
  e.waitUntil(caches.open(LAGER).then(c => c.addAll(DATEIEN.map(d => new Request(d, { cache: 'reload' })))));
});
// Nur eigene alte Speicher löschen: auf derselben Adresse liegen auch andere Apps.
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(namen => Promise.all(namen.filter(n => n.startsWith('cavecast-') && n !== LAGER).map(n => caches.delete(n))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' })
    .then(antwort => {
      if (antwort.status === 200) {
        const kopie = antwort.clone();
        caches.open(LAGER).then(c => c.put(url.pathname, kopie));
      }
      return antwort;
    })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
