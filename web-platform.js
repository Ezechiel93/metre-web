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
    }).catch((error) => {
      dbPromise = null; // un échec passager n'empêche pas l'essai suivant
      throw error;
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
  // Coffre actif : photo et vignette chiffrées dans IndexedDB, déchiffrées en mémoire seulement.
  const urls = new Map();
  const blobOf = (bytes) => new Blob([bytes], { type: 'image/jpeg' });
  const bytesOf = async (v) =>
    v instanceof Blob ? new Uint8Array(await v.arrayBuffer()) : new Uint8Array(v);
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
      if (vault.configured && !vault.keys) throw Error('Métré est verrouillé.');
      const entry = vault.keys
        ? {
            full: await V.sealBytes(vault.keys, full),
            thumb: await V.sealBytes(vault.keys, thumb),
          }
        : { full: blobOf(full), thumb: blobOf(thumb) };
      await put('photos', name, entry);
      remember(name, blobOf(full), blobOf(thumb));
      return true;
    },
    async remove(name) {
      if (!PHOTO_FILE.test(name)) return;
      await del('photos', name).catch(() => {});
      forget(name);
    },
    async read(name) {
      const entry = PHOTO_FILE.test(name) ? await get('photos', name) : null;
      if (!entry) return null;
      const bytes = await bytesOf(entry.full);
      if (!V?.isSealedBytes(bytes)) return bytes;
      if (!vault.keys) throw Error('Métré est verrouillé.');
      return V.openBytes(vault.keys, bytes);
    },
    url: (name, thumb) => urls.get(name)?.[thumb ? 1 : 0] || '',
  };
  async function preparePhotos() {
    const names = (await keys('photos')).filter((k) => PHOTO_FILE.test(k));
    for (const name of names) {
      const e = await get('photos', name);
      if (!e?.full || !e?.thumb) continue;
      let full = await bytesOf(e.full),
        thumb = await bytesOf(e.thumb);
      if (V?.isSealedBytes(full)) {
        if (!vault.keys) continue;
        full = await V.openBytes(vault.keys, full);
        thumb = await V.openBytes(vault.keys, thumb);
      }
      remember(name, blobOf(full), blobOf(thumb));
    }
    window.dispatchEvent(new Event('metre-photos-ready'));
  }

  // ── Coffre (0.24.0) : verrou par code et chiffrement sur la tablette ────────────────────
  // Coffre dans IndexedDB (donnees/metre-coffre), clés en mémoire de la page seulement.
  // Une fois déverrouillé, les relevés sont lus en mémoire (storage ci-dessous) et chaque
  // écriture est chiffrée puis copiée dans IndexedDB. Plus rien en clair dans localStorage.
  const V = typeof MetreVault !== 'undefined' ? MetreVault : null;
  const RECORD = 'metre-coffre',
    TRIES = 'metre-coffre-essais';
  const vault = {
    configured: false,
    keys: null,
    record: null,
    ready: null,
    memory: new Map(),
    problem: null, // 0.83.1 : coffre illisible ou disparu → rien n'est proposé ni écrit
  };
  // 0.83.1 : le coffre est le seul moyen d'ouvrir les dossiers chiffrés. Il est gardé en double
  // (IndexedDB + localStorage, toujours sans secret en clair) et n'est jamais remplacé par un
  // coffre neuf tant que des dossiers chiffrés existent.
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function patiently(read, tries = 3) {
    for (let n = 1; ; n++)
      try {
        return await read();
      } catch (error) {
        if (n >= tries) throw error;
        await pause(300 * n);
      }
  }
  async function saveRecord(record) {
    await put('donnees', RECORD, record);
    vault.record = record;
    copyRecord(record);
  }
  function copyRecord(record) {
    try {
      localStorage.removeItem(RECORD); // jamais l'ancien code si la copie échoue
      localStorage.setItem(RECORD, JSON.stringify(record));
    } catch {}
  }
  function copiedRecord() {
    try {
      const record = JSON.parse(localStorage.getItem(RECORD));
      return record?.format === V?.FORMAT && record?.recovery ? record : null;
    } catch {
      return null;
    }
  }
  const hasSealedData = async () => {
    for (const name of [MAIN, MAIN + '-backup'])
      if (V?.isSealedText(await get('donnees', name))) return true;
    return false;
  };
  const problem = (text) => Object.assign(Error(text), { unreadable: true });
  async function readRecord() {
    try {
      const record = await patiently(() => get('donnees', RECORD));
      if (record) {
        vault.record = record;
        copyRecord(record);
      } else if (await patiently(hasSealedData)) {
        const copy = copiedRecord();
        if (!copy)
          throw problem(
            'La serrure de vos dossiers chiffrés est introuvable. Vos sauvegardes .metre restent lisibles avec votre clé de secours.',
          );
        await saveRecord(copy);
      }
      vault.configured = !!vault.record;
    } catch (error) {
      console.error('Coffre illisible', error);
      vault.problem = error.unreadable
        ? error
        : problem('Cet appareil n’a pas réussi à lire vos dossiers.');
    }
  }
  const savedAt = (raw) => {
    try {
      return Number(JSON.parse(raw).savedAt) || 0;
    } catch {
      return -1;
    }
  };
  const triesNow = async () =>
    (await get('donnees', TRIES).catch(() => null)) || { failures: 0, until: 0 };
  const waitFor = (n) => (n < 5 ? 0 : Math.min(15 * 60 * 1000, 30000 * 2 ** (n - 5)));
  // 0.25.0 : après 10 codes faux de suite, clé de secours obligatoire.
  const blockedError = () =>
    Object.assign(Error('10 codes faux : ouvrez Métré avec votre clé de secours.'), {
      needRecovery: true,
    });
  async function checkPin(pin) {
    const t = await triesNow(),
      wait = t.until - Date.now();
    if (t.failures >= 10) throw blockedError();
    if (wait > 0)
      throw Object.assign(Error('Trop de codes faux. Réessaie dans un moment.'), { wait });
    try {
      const k = await V.unlockWithPin(vault.record, pin);
      await put('donnees', TRIES, { failures: 0, until: 0 });
      return k;
    } catch (error) {
      if (!error.wrongSecret) throw error;
      const failures = t.failures + 1,
        w = failures >= 10 ? 0 : waitFor(failures);
      await put('donnees', TRIES, { failures, until: w ? Date.now() + w : 0 });
      if (failures >= 10) throw blockedError();
      throw Object.assign(Error('Code incorrect.'), { wrongSecret: true, wait: w });
    }
  }
  // Chiffre tout ce qui est encore en clair (localStorage, IndexedDB, photos). Chaque élément
  // est relu et vérifié avant que la version en clair soit remplacée ou effacée.
  async function migrate() {
    const k = vault.keys;
    let done = 0;
    const names = new Set((await keys('donnees')).filter((n) => KEY.test(n)));
    for (let i = 0; i < localStorage.length; i++)
      if (KEY.test(localStorage.key(i))) names.add(localStorage.key(i));
    for (const name of names) {
      const stored = await get('donnees', name).catch(() => null);
      let best = typeof stored === 'string' ? await V.openText(k, stored) : null;
      const local = localStorage.getItem(name);
      if (
        local !== null &&
        !V.isSealedText(local) &&
        (best === null || savedAt(local) > savedAt(best))
      )
        best = local;
      if (
        best !== null &&
        (typeof stored !== 'string' || !V.isSealedText(stored) || best === local)
      ) {
        const sealed = await V.sealText(k, best);
        if ((await V.openText(k, sealed)) !== best) throw Error('Vérification du chiffrement.');
        await put('donnees', name, sealed);
        done++;
      }
    }
    // Copies horodatées et photos : vérifiées une fois pour toutes (ensuite toujours chiffrées).
    const firstTime = !(await get('donnees', RECORD + '-migre').catch(() => null));
    for (const name of firstTime ? await keys('sauvegardes') : []) {
      const v = await get('sauvegardes', name);
      if (typeof v === 'string' && !V.isSealedText(v)) {
        await put('sauvegardes', name, await V.sealText(k, v));
        done++;
      }
    }
    for (const name of firstTime ? await keys('photos') : []) {
      const e = await get('photos', name);
      if (!e?.full || !e?.thumb) continue;
      const full = await bytesOf(e.full),
        thumb = await bytesOf(e.thumb);
      if (V.isSealedBytes(full) && V.isSealedBytes(thumb)) continue;
      await put('photos', name, {
        full: V.isSealedBytes(full) ? full : await V.sealBytes(k, full),
        thumb: V.isSealedBytes(thumb) ? thumb : await V.sealBytes(k, thumb),
      });
      done++;
    }
    if (firstTime) await put('donnees', RECORD + '-migre', true);
    // Tout est chiffré dans IndexedDB : les copies en clair du navigateur sont effacées.
    for (const name of names) localStorage.removeItem(name);
    return done;
  }
  async function open(k) {
    vault.keys = k;
    const migrated = await migrate();
    for (const name of (await keys('donnees')).filter((n) => KEY.test(n))) {
      const v = await get('donnees', name);
      if (typeof v === 'string') vault.memory.set(name, await V.openText(k, v));
    }
    window.MetrePlatform.storage = sealedStorage;
    preparePhotos().catch((error) => console.error('Photos indisponibles', error));
    return { migrated };
  }
  // 0.83.1 : l'écriture chiffrée se termine après coup. L'appli est prévenue du vrai résultat
  // (sealedStorage.onResult) ; une écriture refusée est retentée toutes les 5 secondes.
  const failed = new Set();
  let waiting = 0,
    retryTimer = null;
  function writeSealed(key) {
    waiting++;
    queue = queue.then(async () => {
      let problem = null;
      try {
        // Valeur du moment : une reprise n'écrit jamais une version plus ancienne.
        if (vault.memory.has(key)) {
          const sealed = await V.sealText(vault.keys, vault.memory.get(key));
          await put('donnees', key, sealed);
          if (key === MAIN)
            await snapshot(sealed).catch((error) =>
              console.error('Copie horodatée impossible', error),
            );
        }
        failed.delete(key);
      } catch (error) {
        console.error('Enregistrement chiffré impossible', error);
        problem = error;
        failed.add(key);
      }
      waiting--;
      if (failed.size && !retryTimer)
        retryTimer = setTimeout(() => {
          retryTimer = null;
          for (const k of [...failed]) writeSealed(k);
        }, 5000);
      if (problem || !waiting) sealedStorage.onResult?.(!failed.size);
    });
  }
  // Même interface synchrone que localStorage, pour app.js.
  const sealedStorage = {
    onResult: null,
    getItem: (key) => (vault.memory.has(key) ? vault.memory.get(key) : null),
    setItem(key, value) {
      if (!KEY.test(key) || typeof value !== 'string') throw Error('Clé de stockage refusée.');
      vault.memory.set(key, value);
      writeSealed(key);
    },
    removeItem(key) {
      vault.memory.delete(key);
      queue = queue.then(() => del('donnees', key)).catch(() => {});
    },
  };
  const ops = {
    async status() {
      await vault.ready;
      if (vault.problem) throw vault.problem;
      const t = await triesNow();
      return {
        configured: vault.configured,
        unlocked: !!vault.keys,
        wait: Math.max(0, t.until - Date.now()),
        needRecovery: t.failures >= 10,
      };
    },
    async setup({ pin, recoveryKey }) {
      await vault.ready;
      if (vault.problem) throw vault.problem;
      // Relu juste avant d'écrire : un coffre ou des dossiers chiffrés ne sont jamais écrasés.
      if (vault.configured || (await get('donnees', RECORD)) || (await hasSealedData()))
        throw Error('Métré est déjà protégé par un code.');
      const made = await V.create(pin, recoveryKey);
      await saveRecord(made.record);
      vault.configured = true;
      return open(made.keys);
    },
    async unlock({ pin }) {
      return open(await checkPin(pin));
    },
    close() {
      vault.keys = null;
      return true;
    },
    async verify({ pin }) {
      await checkPin(pin);
      return true;
    },
    async recover({ recoveryKey, pin }) {
      const k = await V.unlockWithRecovery(vault.record, recoveryKey);
      await saveRecord(await V.changePin(vault.record, k, pin));
      await put('donnees', TRIES, { failures: 0, until: 0 });
      return vault.keys ? { migrated: 0 } : open(k);
    },
    async changePin({ pin, newPin }) {
      const k = await checkPin(pin);
      await saveRecord(await V.changePin(vault.record, k, newPin));
      return true;
    },
    async showRecovery({ pin }) {
      return V.recoveryKeyOf(vault.record, await checkPin(pin));
    },
    async sealBackup({ bytes }) {
      if (!vault.keys) throw Error('Métré est verrouillé.');
      return V.sealBackup(vault.keys, bytes);
    },
    async openBackup({ bytes, recoveryKey }) {
      const k = recoveryKey ? await V.backupKeysFromRecovery(recoveryKey) : vault.keys;
      if (!k) throw Object.assign(Error('Clé de secours nécessaire.'), { wrongSecret: true });
      return V.openBackup(k, bytes);
    },
  };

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
    return download(name, blob);
  }
  function download(name, blob) {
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
    vault: V && window.crypto?.subtle ? { call: (op, args = {}) => ops[op](args) } : undefined,
    saveZip: (name, bytes) => deliver(name, new Blob([bytes], { type: 'application/zip' })),
    // 0.64.0 : le plan coté a sa propre fenêtre (Enregistrer / Partager / Copier) ;
    // « Enregistrer » = vrai téléchargement, sans menu de partage.
    saveJpeg: (name, bytes) => download(name, new Blob([bytes], { type: 'image/jpeg' })),
    saveFile: (name, content) =>
      deliver(
        name,
        new Blob([content], {
          type: name.endsWith('.csv') ? 'text/csv;charset=utf-8' : 'application/json',
        }),
      ),
  };
  navigator.storage?.persist?.().catch(() => {});
  vault.ready = readRecord();
  // Sans coffre : comme avant. Avec coffre : rien n'est lu avant le bon code.
  vault.ready.then(() => {
    if (vault.configured || vault.problem) return;
    if (startedEmpty) queue = restoreIfEmpty().catch(() => {});
    preparePhotos().catch((error) => console.error('Photos indisponibles', error));
  });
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
