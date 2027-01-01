// Généré par scripts/prepare-web.mjs : ne pas modifier à la main.
const CACHE = "metre-0.83.3-33da38495297";
const FILES = ["./","LICENSE","icons/icon-192.png","icons/icon-512.png","index.html","manifest.webmanifest","src/app.js","src/app/backup.js","src/app/base.js","src/app/bulk.js","src/app/bureau.js","src/app/checks.js","src/app/create.js","src/app/decisions.js","src/app/deletion.js","src/app/diagnostics.js","src/app/events.js","src/app/exports.js","src/app/fiche.js","src/app/fields.js","src/app/file-menu.js","src/app/finitions.js","src/app/free-plan.js","src/app/heights.js","src/app/journey.js","src/app/moyens.js","src/app/navigation.js","src/app/notes.js","src/app/opening-form.js","src/app/opening-move.js","src/app/photos.js","src/app/plan-cote.js","src/app/plan-pose.js","src/app/plans.js","src/app/prix.js","src/app/report.js","src/app/roof.js","src/app/room.js","src/app/shared-doors.js","src/app/site-plan-draw.js","src/app/site-plan-geometry.js","src/app/site-plan-gestures.js","src/app/site-plan.js","src/app/stair-cards.js","src/app/stair-events.js","src/app/stair-schema.js","src/app/stair-surfaces.js","src/app/stair.js","src/app/state.js","src/app/supports.js","src/app/synthese.js","src/app/visit-tools.js","src/app/visit.js","src/core.js","src/core/base.js","src/core/carnet.js","src/core/controles.js","src/core/escalier.js","src/core/exports.js","src/core/geometrie.js","src/core/mission.js","src/core/ouvertures.js","src/core/plan-ensemble.js","src/core/prix.js","src/core/releve.js","src/core/surfaces.js","src/lock.js","src/storage.js","src/styles/01-base.css","src/styles/02-entete.css","src/styles/03-parcours.css","src/styles/04-visite.css","src/styles/05-photos.css","src/styles/06-bureau.css","src/styles/07-plan-ensemble.css","src/styles/08-fenetres.css","src/styles/09-verrou.css","src/styles/10-rapport.css","src/styles/11-tablette-debout.css","src/styles/12-tablette-couchee.css","src/theme.js","src/transfer.js","src/ux.js","src/vault.js","vendor/LUCIDE-LICENSE.txt","vendor/lucide.min.js","web-platform.js"];
// 0.60.2 : cache 'reload' = fichiers repris sur le serveur, pas dans le cache HTTP du
// navigateur (sinon une version publiée moins de 10 min après la précédente restait l'ancienne).
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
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
