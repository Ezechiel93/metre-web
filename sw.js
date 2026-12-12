// Généré par scripts/prepare-web.mjs : ne pas modifier à la main.
const CACHE = "metre-0.26.0-41cb7a5387a4";
const FILES = ["./","LICENSE","icons/icon-192.png","icons/icon-512.png","index.html","manifest.webmanifest","src/app.js","src/core.js","src/lock.js","src/storage.js","src/styles.css","src/theme.js","src/transfer.js","src/ux.css","src/ux.js","src/vault.js","vendor/LUCIDE-LICENSE.txt","vendor/lucide.min.js","web-platform.js"];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
// Hors ligne d'abord : l'appli s'ouvre toujours depuis le cache. Une nouvelle version est
// téléchargée en arrière-plan et prise au lancement suivant.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)),
  );
});
