/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Version web hors ligne (0.13.0) : pour les appareils où l'APK ne peut pas être installé
// (tablette gérée par l'entreprise). Aucune donnée ne quitte l'appareil : la page est servie
// une fois, puis tout fonctionne sans réseau (service worker).
//
// - Relevés : mémoire du navigateur (comme avant) + copie dans IndexedDB, avec des copies
//   horodatées (au plus toutes les 10 minutes, 60 gardées). Si la mémoire est vidée, les
//   relevés sont repris depuis IndexedDB au lancement suivant.
// - Photos : IndexedDB (photo réduite + vignette), jamais dans le relevé.
// - Stockage « persistant » demandé au navigateur pour qu'il ne l'efface pas de lui-même.
(() => {
  'use strict';
  if (window.MetrePlatform || !window.indexedDB) return;
  const MAIN = 'metre-workbench-v2';
  const KEY = /^metre-workbench-v2(?:-backup|-recovery-\d{1,16})?$/;
  const PHOTO_FILE = /^ph-[a-z0-9-]{6,60}\.jpg$/;
  const SNAPSHOT_EVERY = 10 * 60 * 1000;
  const SNAPSHOTS_KEPT = 60;
  const startedEmpty = localStorage.getItem(MAIN) === null;
  let queue = Promise.resolve(),
    lastSnapshot = 0,
    reloading = false;

  let dbPromise;
  function db() {
    dbPromise ||= new Promise((resolve, reject) => {
      const req = indexedDB.open('metre', 1);
      req.onupgradeneeded = () => {
        const d = req.result;
        d.createObjectStore('donnees');
        d.createObjectStore('sauvegardes');
        d.createObjectStore('photos');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }
  async function tx(store, mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction(store, mode),
        req = fn(t.objectStore(store));
      t.oncomplete = () => resolve(req?.result);
      t.onerror = t.onabort = () => reject(t.error);
    });
  }
  const put = (store, key, value) => tx(store, 'readwrite', (s) => s.put(value, key));
  const get = (store, key) => tx(store, 'readonly', (s) => s.get(key));
  const del = (store, key) => tx(store, 'readwrite', (s) => s.delete(key));
  const keys = (store) => tx(store, 'readonly', (s) => s.getAllKeys());

  async function snapshot(value) {
    if (Date.now() - lastSnapshot < SNAPSHOT_EVERY) return;
    lastSnapshot = Date.now();
    await put('sauvegardes', 'releves-' + new Date().toISOString(), value);
    const list = (await keys('sauvegardes')).sort();
    for (const old of list.slice(0, -SNAPSHOTS_KEPT)) await del('sauvegardes', old);
  }
  function mirror(key, value) {
    if (!KEY.test(key) || typeof value !== 'string') return;
    queue = queue
      .then(async () => {
        if (reloading) return;
        await put('donnees', key, value);
        if (key === MAIN) await snapshot(value);
      })
      .catch((error) => console.error('Copie IndexedDB impossible', error));
  }
  async function restoreIfEmpty() {
    let restored = false;
    for (const key of [MAIN, MAIN + '-backup']) {
      const data = await get('donnees', key).catch(() => null);
      if (typeof data === 'string' && data) {
        localStorage.setItem(key, data);
        restored = true;
      }
    }
    if (restored && !sessionStorage.getItem('metre-restored')) {
      sessionStorage.setItem('metre-restored', '1');
      reloading = true;
      location.reload();
    }
  }

  // Photos : adresses blob: préparées au lancement (les vignettes s'affichent sans réseau).
  const urls = new Map();
  const blobOf = (bytes) => new Blob([bytes], { type: 'image/jpeg' });
  function remember(name, full, thumb) {
    forget(name);
    urls.set(name, [URL.createObjectURL(full), URL.createObjectURL(thumb)]);
  }
  function forget(name) {
    for (const u of urls.get(name) || []) URL.revokeObjectURL(u);
    urls.delete(name);
  }
  const photos = {
    async save(name, full, thumb) {
      if (!PHOTO_FILE.test(name)) throw Error('Photo refusée.');
      const entry = { full: blobOf(full), thumb: blobOf(thumb) };
      await put('photos', name, entry);
      remember(name, entry.full, entry.thumb);
      return true;
    },
    async remove(name) {
      if (!PHOTO_FILE.test(name)) return;
      await del('photos', name).catch(() => {});
      forget(name);
    },
    async read(name) {
      const entry = PHOTO_FILE.test(name) ? await get('photos', name) : null;
      return entry ? new Uint8Array(await entry.full.arrayBuffer()) : null;
    },
    url: (name, thumb) => urls.get(name)?.[thumb ? 1 : 0] || '',
  };
  async function preparePhotos() {
    const d = await db();
    await new Promise((resolve, reject) => {
      const t = d.transaction('photos', 'readonly');
      t.objectStore('photos').openCursor().onsuccess = (e) => {
        const c = e.target.result;
        if (!c) return;
        if (PHOTO_FILE.test(c.key) && c.value?.full && c.value?.thumb)
          remember(c.key, c.value.full, c.value.thumb);
        c.continue();
      };
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error);
    });
    window.dispatchEvent(new Event('metre-photos-ready'));
  }

  // Exports : menu de partage de l'appareil si possible, sinon téléchargement.
  async function deliver(name, blob) {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Métré — ' + name });
        return true;
      } catch (error) {
        if (error?.name === 'AbortError') return false;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return true;
  }

  window.MetrePlatform = {
    name: 'web',
    mirror,
    photos,
    saveZip: (name, bytes) => deliver(name, new Blob([bytes], { type: 'application/zip' })),
    saveFile: (name, content) =>
      deliver(
        name,
        new Blob([content], {
          type: name.endsWith('.csv') ? 'text/csv;charset=utf-8' : 'application/json',
        }),
      ),
  };
  navigator.storage?.persist?.().catch(() => {});
  if (startedEmpty) queue = restoreIfEmpty().catch(() => {});
  preparePhotos().catch((error) => console.error('Photos indisponibles', error));
  if (
    'serviceWorker' in navigator &&
    (location.protocol === 'https:' || location.hostname === 'localhost')
  )
    registerWorker();
  // Nouvelle version : l'appli s'ouvre depuis le cache (hors ligne) ; quand une version plus
  // récente vient d'être téléchargée, un bandeau propose de l'afficher en un toucher (AvG).
  function registerWorker() {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker
      .register('sw.js')
      .then((reg) => {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') reg.update().catch(() => {});
        });
      })
      .catch((error) => console.error(error));
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController) showUpdateBanner();
    });
  }
  function showUpdateBanner() {
    if (document.getElementById('mw-update-banner')) return;
    const bar = document.createElement('div'),
      text = document.createElement('span'),
      button = document.createElement('button');
    bar.id = 'mw-update-banner';
    bar.setAttribute('role', 'status');
    bar.style.cssText =
      'position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:1000;display:flex;' +
      'align-items:center;gap:12px;padding:8px 8px 8px 16px;border-radius:999px;' +
      'background:#1f5fbf;color:#fff;font:600 15px/1.2 system-ui,sans-serif;' +
      'box-shadow:0 10px 30px rgb(0 0 0/.25);max-width:calc(100vw - 20px);white-space:nowrap';
    text.textContent = 'Nouvelle version de Métré';
    button.type = 'button';
    button.textContent = 'Mettre à jour';
    button.style.cssText =
      'min-height:40px;padding:0 16px;border:0;border-radius:999px;background:#fff;' +
      'color:#1f5fbf;font:700 15px system-ui,sans-serif;cursor:pointer';
    button.addEventListener('click', () => location.reload());
    bar.append(text, button);
    document.body.append(bar);
  }
})();
