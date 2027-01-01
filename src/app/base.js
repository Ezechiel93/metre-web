/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// État partagé, données enregistrées, listes de revêtements et supports.
// Script classique partagé avec les autres fichiers de src/app/ (portée globale commune),
// chargé avant src/app.js ; voir docs/architecture.md.

const C = MetreCore,
  U = MetreUX,
  T = MetreTransfer,
  root = document.getElementById('metre-workbench'),
  q = (s) => root.querySelector(s),
  qa = (s) => [...root.querySelectorAll(s)],
  storageKey = 'metre-workbench-v2';
// Doit rester égale à « version » de package.json (vérifié par tests/desktop.test.cjs).
const APP_VERSION = '0.83.2';
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const fmt = (n) =>
  n === null || n === 'À confirmer'
    ? 'À confirmer'
    : Number.isFinite(n)
      ? n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : '—';
const area = (n) => (n === null ? 'À confirmer' : fmt(n) + ' <small>m²</small>');
let projects = [],
  active = 0,
  selectedB = null,
  selectedF = null,
  selectedR = null,
  tab = 'geometry',
  zoneWall = 'wallA',
  editorOpen = false,
  // 0.22.0 : murs dépliés (choix par pièce, sinon dépliés seulement s'ils diffèrent) ;
  // surface dont la liste « Définir le support » est ouverte.
  wallsOpen = {},
  supportPick = null,
  bulkWalls = new Set(),
  editingOpening = null,
  storageAvailable = true,
  loadedWorkspace = false,
  recoveredMeasures = 0,
  // Étape affichée (accueil, mission, appel ou travail sur les pièces) : état d'affichage seulement.
  view = 'work';
// 0.10.4 (AvG) : listes logiques selon la surface (pas de parquet au mur). Toujours en saisie
// libre ; les valeurs déjà saisies restent telles quelles. `supports` / `finishes` ne gardent
// plus que les libellés ajoutés par l'utilisateur (proposés partout, à la fin).
const FINISH_BY = {
    sol: [
      'Carrelage',
      'Parquet',
      'Parquet flottant',
      'Stratifié',
      'Lino',
      'Sol PVC',
      'Moquette',
      'Tomettes',
      'Béton ciré',
      'Résine',
      'Sans revêtement',
      'Non identifié',
    ],
    murs: [
      'Peinture mate',
      'Peinture satinée',
      'Peinture brillante',
      'Papier peint',
      'Toile de verre',
      'Faïence',
      'Lambris',
      'Tissu mural',
      'Enduit décoratif',
      'Crépi',
      'Sans revêtement',
      'Non identifié',
    ],
    plafond: [
      'Peinture mate',
      'Peinture satinée',
      'Papier peint',
      'Toile de verre',
      'Dalles de faux plafond',
      'Lambris',
      'Plâtre',
      'Enduit',
      'Crépi',
      'Dalles polystyrène',
      'Sans revêtement',
      'Non identifié',
    ],
    facade: [
      'Enduit',
      'Crépi',
      'Peinture façade',
      'Bardage',
      'Pierre apparente',
      'Brique apparente',
      'Sans revêtement',
      'Non identifié',
    ],
  },
  SUPPORT_BY = {
    sol: ['Chape ciment', 'Dalle béton', 'Plancher bois', 'Ancien carrelage', 'Non identifié'],
    murs: [
      'BA13',
      'BA13 hydrofuge',
      'Plâtre',
      'Carreau de plâtre',
      'Béton',
      'Brique',
      'Parpaing',
      'Pierre',
      'Bois',
      'Non identifié',
    ],
    plafond: ['BA13', 'Plâtre', 'Hourdis', 'Béton', 'Bois', 'Non identifié'],
    facade: ['Parpaing', 'Brique', 'Béton', 'Pierre', 'Bois', 'Non identifié'],
  },
  OLD_DEFAULTS = new Set([
    'BA13',
    'BA13 hydrofuge',
    'Plâtre',
    'Béton',
    'Brique',
    'Parpaing',
    'Bois',
    'Enduit',
    'Chape ciment',
    'Non identifié',
    'Lino',
    'Sol PVC',
    'Moquette',
    'Papier peint',
    'Toile de verre',
    'Peinture mate',
    'Peinture satinée',
    'Peinture brillante',
    'Carrelage',
    'Faïence',
    'Parquet',
    'Stratifié',
    'Sans revêtement',
  ]),
  builtIn = (by) => new Set(Object.values(by).flat()),
  customOnly = (list, by) =>
    list.filter(
      (x) =>
        typeof x === 'string' &&
        x.length < 121 &&
        x.trim() &&
        !OLD_DEFAULTS.has(x) &&
        !builtIn(by).has(x),
    );
// Famille d'une surface : sol, plafond (et pans), murs, ou façade.
const surfaceFamily = (key, r) =>
  r?.shape === 'facade'
    ? 'facade'
    : /^floor/.test(key || '')
      ? 'sol'
      : /^ceiling/.test(key || '')
        ? 'plafond'
        : 'murs';
// 0.83.0 : « Mes coûts », saisis une fois pour tous les dossiers (src/app/prix.js).
let couts = C.cleanCouts();
let supports = [],
  finishes = [];
let lastDeleted = null,
  undoShownFor = null,
  undoBarUntil = 0,
  openingDrafts = {},
  draftOwner = null;
// 0.11.0 : sur PC, les relevés sont écrits dans un fichier (copies horodatées gérées par
// l'application de bureau) ET dans le navigateur, qui reste la copie de repli et permet de
// revenir à une ancienne version. Au chargement, la copie la plus récente gagne ; un premier
// lancement reprend les relevés du navigateur sans perte (migration).
// 0.24.0 : Métré protégé par un code → seul le stockage chiffré est utilisé ; plus aucune
// copie en clair dans la mémoire du navigateur.
let sealed; // initialisé au démarrage (setup)
let fileStore; // initialisé au démarrage (setup)
const savedAtOf = (raw) => {
  try {
    return Number(JSON.parse(raw).savedAt) || 0;
  } catch {
    return -1;
  }
};
let persistence; // initialisé au démarrage (setup)
let restored; // initialisé au démarrage (setup)
function ctx() {
  const p = projects[active] || null;
  const b = p?.buildings.find((x) => x.id === selectedB) || p?.buildings[0] || null;
  const f = b?.floors.find((x) => x.id === selectedF) || b?.floors[0] || null;
  const r = f?.rooms.find((x) => x.id === selectedR) || f?.rooms[0] || null;
  selectedB = b?.id || null;
  selectedF = f?.id || null;
  selectedR = r?.id || null;
  return { p, b, f, r };
}
// 0.68.0 : supprimer = toujours la même corbeille rouge (`attrs` : data-…, aria-label).
const trashBtn = (attrs) =>
  '<button type="button" class="icon-action trash-action cursor-interaction" ' +
  attrs +
  '><i data-lucide="trash-2" aria-hidden="true"></i></button>';
function refreshIcons() {
  if (typeof lucide !== 'undefined')
    lucide.createIcons({ attrs: { width: 16, height: 16, 'stroke-width': 1.7 } });
}
// 0.28.1 (AvG) : rappel non bloquant quand des photos sortent de Métré sans chiffrement.
const CLEAR_PHOTOS_NOTE =
  ' Ces photos ne sont plus chiffrées : envoyez-les par un canal pro et supprimez le fichier après l’envoi.';
function message(text, error = false) {
  const el = q('#mw-message');
  el.textContent = text;
  el.style.color = error ? 'var(--danger)' : 'var(--sub)';
  // 0.67.0 : sur la tablette debout, une confirmation passe en bulle quelques secondes
  // (11-tablette-debout.css) ; une erreur reste à sa place, sous les onglets.
  el.classList.remove('is-note');
  void el.offsetWidth;
  el.classList.toggle('is-note', !error && !!text);
}
let keepDates = false; // reprise d'une sauvegarde : garder la date du fichier (0.16.0)
function save() {
  if (projects[active] && !keepDates) projects[active].updatedAt = new Date().toISOString();
  try {
    persistence.save({
      projects,
      activeIndex: active,
      supports,
      finishes,
      couts,
      lastDeleted,
      openingDrafts,
    });
  } catch (error) {
    storageAvailable = false;
    q('#mw-save-state').textContent = 'Modification non enregistrée';
    throw Error(
      'Modification annulée : ' + error.message + ' Vérifiez le stockage de cet appareil.',
    );
  }
  storageAvailable = true;
  // Stockage chiffré de la tablette : « Enregistré » seulement une fois l'écriture faite.
  if (sealed && fileStore && 'onResult' in fileStore) {
    if (!unsavedBar) q('#mw-save-state').textContent = 'Enregistrement…';
  } else showSaved();
}
function showSaved() {
  q('#mw-save-state').textContent =
    'Enregistré · ' +
    new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}
// 0.83.1 : l'appareil a refusé l'écriture (mémoire pleine…). Les modifications ne vivent que
// dans la page ouverte : bandeau rouge jusqu'à ce qu'une nouvelle tentative réussisse.
let unsavedBar = null;
function saveResult(ok) {
  if (ok) {
    unsavedBar?.remove();
    unsavedBar = null;
    return showSaved();
  }
  q('#mw-save-state').textContent = 'Modification non enregistrée';
  if (unsavedBar) return;
  unsavedBar = document.createElement('div');
  unsavedBar.id = 'mw-unsaved';
  unsavedBar.className = 'backup-banner is-unsaved';
  unsavedBar.setAttribute('role', 'alert');
  unsavedBar.innerHTML =
    '<span class="backup-banner-ic" aria-hidden="true">!</span><span class="backup-banner-text"><b>Dernières modifications non enregistrées.</b>La mémoire de l’appareil est peut-être pleine. Ne fermez pas Métré : sauvegardez ce dossier.</span><button type="button" class="primary cursor-interaction" data-export-dossier>Sauvegarder maintenant</button>';
  root.append(unsavedBar);
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
function setupBase() {
  sealed = typeof MetreLock !== 'undefined' && MetreLock.active;
  fileStore = window.MetrePlatform?.storage || null;
  if (sealed && fileStore && 'onResult' in fileStore) fileStore.onResult = saveResult;
  persistence = MetreStorage.create(
    {
      getItem: (key) => {
        if (sealed) return fileStore.getItem(key);
        const local = localStorage.getItem(key);
        if (!fileStore) return local;
        const disk = fileStore.getItem(key);
        if (disk === null || local === null) return disk ?? local;
        return savedAtOf(local) > savedAtOf(disk) ? local : disk;
      },
      setItem: (key, value) => {
        if (sealed) return fileStore.setItem(key, value);
        localStorage.setItem(key, value);
        if (fileStore) fileStore.setItem(key, value);
        else window.MetrePlatform?.mirror?.(key, value);
      },
    },
    (input) => U.parseDraft(C, input),
  );
  restored = persistence.load();
  if (restored.value) {
    const saved = restored.value;
    openingDrafts = U.cleanDrafts(saved.openingDrafts);
    projects = saved.projects;
    projects.forEach(C.applyBpu); // 0.81.0 : dossiers IMH d'avant cette version
    active = saved.activeIndex;
    lastDeleted = saved.lastDeleted;
    undoShownFor = lastDeleted;
    recoveredMeasures = saved.repaired;
    loadedWorkspace = true;
    couts = C.cleanCouts(saved.couts);
    if (Array.isArray(saved.supports))
      supports = [...new Set(customOnly(saved.supports, SUPPORT_BY))];
    if (Array.isArray(saved.finishes))
      finishes = [...new Set(customOnly(saved.finishes, FINISH_BY))];
  }
  if (restored.error) storageAvailable = false;
  if (!loadedWorkspace) projects = [U.project(C)];
}
