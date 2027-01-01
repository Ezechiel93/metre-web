/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// État de Métré : dossiers, pièce ouverte, onglet, choix en cours, enregistrement.

import { C, U, q, root } from './base.js';
import { FINISH_BY, SUPPORT_BY, builtIn, customOnly } from './finitions.js';

// RÈGLE : ces variables se lisent partout, mais ne changent qu'ici, par les fonctions nommées
// ci-dessous. Ailleurs, l'écriture est refusée par le navigateur lui-même (import en lecture seule).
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
// 0.83.0 : « Mes coûts », saisis une fois pour tous les dossiers (src/app/prix.js).
export let couts = C.cleanCouts();
export let supports = [],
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
export let sealed; // initialisé au démarrage (setup)
let fileStore; // initialisé au démarrage (setup)
const savedAtOf = (raw) => {
  try {
    return Number(JSON.parse(raw).savedAt) || 0;
  } catch {
    return -1;
  }
};
let persistence; // initialisé au démarrage (setup)
export let restored; // initialisé au démarrage (setup)
export function ctx() {
  const p = projects[active] || null;
  const b = p?.buildings.find((x) => x.id === selectedB) || p?.buildings[0] || null;
  const f = b?.floors.find((x) => x.id === selectedF) || b?.floors[0] || null;
  const r = f?.rooms.find((x) => x.id === selectedR) || f?.rooms[0] || null;
  selectedB = b?.id || null;
  selectedF = f?.id || null;
  selectedR = r?.id || null;
  return { p, b, f, r };
}
let keepDates = false; // reprise d'une sauvegarde : garder la date du fichier (0.16.0)
export function save() {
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

// ── Dossier et pièce ouverts ────────────────────────────────────────────────────────────
export function selectPlace(bid = null, fid = null, rid = null) {
  selectedB = bid;
  selectedF = fid;
  selectedR = rid;
}
export function selectProject(index) {
  active = index;
  selectPlace();
}
// Se placer sur une pièce précise, quel que soit le dossier ouvert (retour arrière).
export function selectRoomOf(p, b, f, r) {
  active = projects.indexOf(p);
  selectPlace(b.id, f.id, r.id);
}
export function addProject(p) {
  projects.push(p);
  selectProject(projects.length - 1);
}
export function replaceProject(index, p) {
  projects.splice(index, 1, p);
  selectProject(index);
}
export function takeProjectOut(index) {
  projects.splice(index, 1);
  selectProject(Math.min(active, Math.max(0, projects.length - 1)));
}
export function putProjectBack(index, p) {
  projects.splice(Math.min(index, projects.length), 0, p);
}
// Retire plusieurs dossiers ; il en reste toujours un, `keep` si possible.
export function dropProjects(ids, keep) {
  projects = projects.filter((pr) => !ids.has(pr.id));
  if (!projects.length) projects = [U.project(C)];
  if (lastDeleted?.kind === 'project' && ids.has(lastDeleted.item?.id)) lastDeleted = null;
  selectProject(Math.max(0, projects.indexOf(keep)));
}

// ── Ce qui est affiché ──────────────────────────────────────────────────────────────────
export function keepView(value) {
  view = value;
}
// Seulement retenir l'onglet ; pour l'afficher : setTab (navigation.js).
export function keepTab(value) {
  tab = value;
}
export function chooseZone(key) {
  zoneWall = key;
}
export function openEditor(key) {
  zoneWall = key;
  editorOpen = true;
}
export function closeEditor() {
  editorOpen = false;
}
export function pickSupport(key) {
  supportPick = key;
}
export function unfoldWalls(rid, open) {
  wallsOpen[rid] = open;
}
export function forgetWalls(rid) {
  delete wallsOpen[rid];
}
export function tickWall(key, on) {
  if (on) bulkWalls.add(key);
  else bulkWalls.delete(key);
}
export function untickWalls() {
  bulkWalls.clear();
}

// ── Saisie d'une ouverture, libellés ajoutés, suppression ───────────────────────────────
export function editOpeningId(id) {
  editingOpening = id;
}
export function ownDraft(rid) {
  draftOwner = rid;
}
export function keepDraft(rid, draft) {
  openingDrafts[rid] = draft;
}
export function dropDraft(rid) {
  delete openingDrafts[rid];
}
export function addChoices(support, finish) {
  if (support && !supports.includes(support) && !builtIn(SUPPORT_BY).has(support))
    supports.push(support);
  if (finish && !finishes.includes(finish) && !builtIn(FINISH_BY).has(finish))
    finishes.push(finish);
}
export function keepCouts(next) {
  couts = next;
}
export function rememberDeleted(deleted) {
  lastDeleted = deleted;
}
// Nouvelle suppression (ou retour arrière) : vrai une seule fois, et relance les 8 secondes.
export function newDeletion() {
  if (lastDeleted === undoShownFor) return false;
  undoShownFor = lastDeleted;
  undoBarUntil = lastDeleted ? Date.now() + 8000 : 0;
  return true;
}
// Enregistre sans changer la date du dossier pendant `fn` ; renvoie le résultat de `fn`.
export function withDatesKept(kept, fn) {
  const before = keepDates;
  keepDates = before || kept;
  try {
    return fn();
  } finally {
    keepDates = before;
  }
}

// ── Retour en arrière quand une modification échoue (voir mutate) ───────────────────────
// Un écran qui a son propre état à remettre en place le confie ici : `read` donne l'état,
// `write` le remet.
function cloneState(value) {
  if (value instanceof Set) return new Set(value);
  if (Array.isArray(value)) return value.map(cloneState);
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cloneState(item)]));
  return value;
}
const history = [];
export function keepInHistory(read, write) {
  history.push({ read, write });
}
export function snapshot() {
  return history.map((part) => cloneState(part.read()));
}
export function restore(state) {
  history.forEach((part, i) => part.write(state[i]));
}
keepInHistory(
  () => ({
    projects,
    active,
    supports,
    finishes,
    couts,
    lastDeleted,
    openingDrafts,
    selectedB,
    selectedF,
    selectedR,
    tab,
    zoneWall,
    editorOpen,
    bulkWalls,
    editingOpening,
  }),
  (state) => {
    ({
      projects,
      active,
      supports,
      finishes,
      couts,
      lastDeleted,
      openingDrafts,
      selectedB,
      selectedF,
      selectedR,
      tab,
      zoneWall,
      editorOpen,
      bulkWalls,
      editingOpening,
    } = state);
    draftOwner = null;
  },
);

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupState() {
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

export {
  active,
  bulkWalls,
  draftOwner,
  editingOpening,
  editorOpen,
  lastDeleted,
  openingDrafts,
  projects,
  recoveredMeasures,
  selectedR,
  storageAvailable,
  supportPick,
  tab,
  undoBarUntil,
  view,
  wallsOpen,
  zoneWall,
};
