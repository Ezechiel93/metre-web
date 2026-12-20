/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Rappel de sauvegarde, export et reprise du dossier.
// Script classique partagé avec les autres fichiers de src/app/ (portée globale commune),
// chargé avant src/app.js ; voir docs/architecture.md.

// ── 0.16.0 : sauvegarde « relevé + photos » en un seul fichier (tablette → PC) ─────────
// Sur la tablette, les données ne vivent que dans le navigateur : un rappel discret
// (Bureau et Mes missions, jamais pendant la visite) propose d'en faire une copie tant que
// le relevé a changé depuis la dernière sauvegarde. Sur le PC, sauvegardes automatiques.
const SENT_KEY = 'metre-dossiers-sauvegardes';
let nudgeWanted; // initialisé au démarrage (setup)
const signatures = new Map();
function signature(pr) {
  const cached = signatures.get(pr);
  if (cached && cached.at === pr.updatedAt) return cached.sig;
  const { updatedAt, ...rest } = pr;
  const text = JSON.stringify(rest);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  const sig = text.length + '-' + (h >>> 0).toString(36);
  signatures.set(pr, { at: pr.updatedAt, sig });
  return sig;
}
function sentList() {
  try {
    const v = JSON.parse(localStorage.getItem(SENT_KEY) || '{}');
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}
function needsBackup(pr) {
  if (!nudgeWanted || !pr) return false;
  const m = C.missionOf(pr),
    used =
      m.ref ||
      m.client ||
      m.adresse ||
      C.roomsIn(pr).some((r) => (r.photos || []).length || C.measure(r).valid);
  if (!used) return false;
  return sentList()[pr.id] !== signature(pr);
}
function markSent(pr) {
  const list = sentList(),
    ids = new Set(projects.map((x) => x.id));
  for (const k of Object.keys(list)) if (!ids.has(k)) delete list[k];
  list[pr.id] = signature(pr);
  try {
    localStorage.setItem(SENT_KEY, JSON.stringify(list));
  } catch {}
  clearDirty(pr);
}
// 0.32.0 (AvG, ergonomie lot 3) : le bandeau orange devient une pastille dans l'en-tête
// (« ⚠ 2 à sauvegarder »), sur Mes missions et au Bureau. Un toucher sauvegarde le dossier en
// cours, ou sur Mes missions le premier qui en a besoin. L'étiquette sur chaque carte reste.
// 0.59.0 (AvG, lot B) : sur Mes dossiers, le ⚠ du haut ne s'allume que pour un dossier qui
// attend sa sauvegarde depuis plus de 24 h (l'étiquette « À sauvegarder » de la carte et le
// rappel du Bureau ne changent pas). « Depuis » = première fois qu'on l'a vu non sauvegardé.
const DIRTY_KEY = 'metre-dossiers-a-sauvegarder-depuis',
  OVERDUE_MS = 24 * 3600 * 1000;
function overdue(pr) {
  if (!needsBackup(pr)) return false;
  let list = {};
  try {
    list = JSON.parse(localStorage.getItem(DIRTY_KEY) || '{}') || {};
  } catch {}
  if (!Number.isFinite(list[pr.id])) {
    list[pr.id] = Date.now();
    try {
      localStorage.setItem(DIRTY_KEY, JSON.stringify(list));
    } catch {}
  }
  return Date.now() - list[pr.id] > OVERDUE_MS;
}
function clearDirty(pr) {
  try {
    const list = JSON.parse(localStorage.getItem(DIRTY_KEY) || '{}') || {};
    delete list[pr.id];
    localStorage.setItem(DIRTY_KEY, JSON.stringify(list));
  } catch {}
}
function backupTarget() {
  const p = ctx().p,
    home = view === 'home' || !p;
  if (!home) return currentStep() === 'bureau' && needsBackup(p) ? p : null;
  return projects.find(overdue) || null;
}
function renderNudge() {
  const pill = q('#mw-backup-nudge');
  if (!pill) return;
  const p = ctx().p,
    home = view === 'home' || !p,
    count = home ? projects.filter(overdue).length : backupTarget() ? 1 : 0;
  pill.hidden = !count;
  if (!count) return;
  q('#mw-nudge-text').textContent = count > 1 ? count + ' à sauvegarder' : 'À sauvegarder';
  pill.setAttribute('aria-label', q('#mw-nudge-text').textContent);
  const target = backupTarget();
  pill.title =
    '« ' +
    (target?.name || '') +
    ' » n’est enregistré que sur cet appareil. Toucher pour sauvegarder le dossier (avec photos) et le reprendre sur le PC.';
}
async function exportDossier(p = ctx().p) {
  if (!p) return;
  message('Préparation de la sauvegarde…');
  const out = await T.exportDossier(p, photoBytes, APP_VERSION);
  // 0.24.0 : Métré protégé → sauvegarde chiffrée (.metre), lisible seulement avec la clé.
  let name = fileSafe(p.name || 'dossier').slice(0, 60) + '-metre.zip',
    bytes = out.bytes;
  if (sealed) {
    bytes = await MetreLock.sealBackup(bytes);
    name = name.replace(/\.zip$/, '.metre');
  }
  const saved = await saveZipFile(name, bytes, 'dossier');
  if (!saved) {
    message('Sauvegarde annulée.');
    return;
  }
  markSent(p);
  render();
  message(
    'Dossier sauvegardé, avec ' +
      out.photos +
      ' photo' +
      (out.photos > 1 ? 's' : '') +
      (out.missing
        ? ' (' + out.missing + ' absente' + (out.missing > 1 ? 's' : '') + ' sur cet appareil)'
        : '') +
      '. Sur le PC : Fichier → Ouvrir une sauvegarde.' +
      (!sealed && out.photos ? CLEAR_PHOTOS_NOTE : ''),
    out.missing > 0,
  );
}

// Reprise d'une sauvegarde : ZIP « relevé + photos » (0.16.0) ou ancien fichier JSON.
const validId = (v) => typeof v === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(v);
const frDate = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(+d)
    ? 'date inconnue'
    : d.toLocaleDateString('fr-FR') +
        ' à ' +
        d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};
const countText = (pr) => {
  const rooms = C.roomsIn(pr),
    photos = rooms.reduce((n, r) => n + (r.photos || []).length, 0);
  return (
    rooms.length +
    ' pièce' +
    (rooms.length > 1 ? 's' : '') +
    ', ' +
    photos +
    ' photo' +
    (photos > 1 ? 's' : '')
  );
};
function askImportMode(local, incoming) {
  const dialog = q('#mw-import-dialog');
  q('#mw-import-local').textContent =
    'Sur cet appareil : modifié le ' + frDate(local.updatedAt) + ' (' + countText(local) + ').';
  q('#mw-import-incoming').textContent =
    'Dans le fichier : modifié le ' +
    frDate(incoming.updatedAt) +
    ' (' +
    countText(incoming) +
    ').';
  q('#mw-import-older').hidden = !(Date.parse(incoming.updatedAt) < Date.parse(local.updatedAt));
  return new Promise((resolve) => {
    const done = (mode) => {
      dialog.removeEventListener('close', onClose);
      if (dialog.open) dialog.close();
      resolve(mode);
    };
    const onClose = () => done(null);
    dialog.addEventListener('close', onClose);
    q('#mw-import-replace').onclick = () => done('replace');
    q('#mw-import-both').onclick = () => done('both');
    q('#mw-import-cancel').onclick = () => done(null);
    dialog.showModal();
  });
}
async function importPhotos(pr, photos) {
  let added = 0,
    missing = 0;
  for (const file of T.photoFiles(pr)) {
    const data = photos.get(file);
    if (await photoBytes(file)) continue;
    if (!data) {
      missing++;
      continue;
    }
    try {
      const thumb = await shrinkImage(new Blob([data], { type: 'image/jpeg' }), 360, 0.7);
      await PH.save(file, data, thumb);
      added++;
    } catch {
      missing++;
    }
  }
  return { added, missing };
}
async function importBackup(file) {
  let bytes = new Uint8Array(await file.arrayBuffer());
  // 0.24.0 : sauvegarde chiffrée (.metre) → déchiffrée en mémoire, puis lue comme un ZIP.
  if (typeof MetreVault !== 'undefined' && MetreVault.isBackup(bytes)) {
    if (typeof MetreLock === 'undefined' || !MetreLock.available)
      throw Error('sauvegarde chiffrée : à ouvrir avec Métré sur le PC ou la tablette.');
    bytes = await MetreLock.openBackup(bytes);
  }
  let raw,
    photos = new Map();
  if (T.isZip(bytes)) ({ project: raw, photos } = await T.readDossier(bytes));
  else {
    if (bytes.length > 2 * 1024 * 1024) throw Error('Le fichier dépasse 2 Mo.');
    try {
      raw = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw Error('ce fichier n’est pas une sauvegarde Métré.');
    }
  }
  const loaded = U.parseDraft(C, raw),
    p = loaded.project,
    origin = validId(raw?.origin) ? raw.origin : validId(raw?.id) ? raw.id : null;
  if (origin) p.origin = origin;
  if (typeof raw?.updatedAt === 'string' && !Number.isNaN(Date.parse(raw.updatedAt)))
    p.updatedAt = raw.updatedAt;
  const existing = origin ? projects.findIndex((x) => x.origin === origin || x.id === origin) : -1;
  const mode = existing >= 0 ? await askImportMode(projects[existing], p) : 'add';
  if (!mode) {
    message('Reprise annulée : rien n’a changé.');
    return;
  }
  const ph = await importPhotos(p, photos);
  const at = mode === 'replace' ? existing : -1;
  keepDates = true;
  let done;
  try {
    done = mutate(() => {
      tab = 'geometry';
      if (at >= 0) {
        // La version remplacée reste récupérable avec « Annuler la dernière suppression ».
        lastDeleted = {
          kind: 'project',
          ids: { pid: projects[at].id },
          index: at,
          item: C.copy(projects[at]),
          replaced: true,
        };
        projects.splice(at, 1, p);
        active = at;
      } else {
        projects.push(p);
        active = projects.length - 1;
      }
      selectedB = selectedF = selectedR = null;
      bulkWalls.clear();
      editorOpen = false;
      resetOpening();
    });
  } finally {
    keepDates = false;
  }
  if (!done) return;
  // Le relevé vient d'un fichier : il existe déjà ailleurs, pas besoin de le rappeler.
  markSent(p);
  renderNudge();
  const parts = [
    at >= 0
      ? 'Dossier remplacé par la version du fichier (l’ancienne reste récupérable avec ↶).'
      : 'Dossier ouvert. Les autres dossiers ont été conservés.',
  ];
  if (ph.added)
    parts.push(
      ph.added +
        ' photo' +
        (ph.added > 1 ? 's' : '') +
        ' ajoutée' +
        (ph.added > 1 ? 's' : '') +
        '.',
    );
  if (ph.missing)
    parts.push(
      ph.missing +
        ' photo' +
        (ph.missing > 1 ? 's' : '') +
        ' absente' +
        (ph.missing > 1 ? 's' : '') +
        ' du fichier.',
    );
  if (loaded.repaired) parts.push(loaded.repaired + ' mesure(s) invalide(s) à compléter.');
  message(parts.join(' '), loaded.repaired > 0 || ph.missing > 0);
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
function setupBackup() {
  nudgeWanted = window.MetrePlatform?.name !== 'windows';
  root.addEventListener('click', (e) => {
    const pill = e.target.closest('#mw-backup-nudge');
    if (pill || e.target.closest('[data-export-dossier]'))
      exportDossier(pill ? backupTarget() : ctx().p).catch((err) =>
        message('Sauvegarde impossible : ' + err.message, true),
      );
  });
  // Photo absente (relevé repris d'un autre appareil) : on le dit, sans image cassée.
  root.addEventListener(
    'error',
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || !img.closest('.photo-thumb, .photo-frame')) return;
      img.closest('.photo-thumb, .photo-frame').classList.add('is-missing');
      img.remove();
    },
    true,
  );
  bureau.addEventListener('click', (e) => {
    const go = e.target.closest('[data-bureau-open]');
    if (!go) return;
    navigate(go.dataset.bid, go.dataset.fid, go.dataset.rid);
    goStep('visite');
    requestTab('geometry');
  });
}
