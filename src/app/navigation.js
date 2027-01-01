/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Historique (annuler), navigation entre pièces et onglets.

import { C, U, message, q, qa, root } from './base.js';
import {
  closeEditor,
  ctx,
  keepTab,
  restore,
  save,
  selectPlace,
  snapshot,
  tab,
  untickWalls,
} from './state.js';
import { nextRoomOf } from './checks.js';
import { rememberOpening, render, resetOpening } from './room.js';
import { renderJourney } from './journey.js';

export function ensureRoom(room) {
  U.ensureSurfaces(C, room, ctx().p?.uxDefaults === U.policy);
}
export function prepareCreated(item) {
  return ctx().p?.uxDefaults === U.policy ? U.neutralize(item, C) : item;
}
export function checkCreation(action, data) {
  if (action === 'add-facade' || action === 'add-stair') action = 'add-room';
  const { p, b, f } = ctx();
  let added = 0;
  if (action === 'add-building' || action === 'copy-building') {
    if (p.buildings.length >= 100) throw Error('Ce dossier contient déjà 100 bâtiments.');
    const source = action === 'copy-building' ? p.buildings.find((x) => x.id === data.bid) : null;
    added = source ? C.roomsIn(source).length : 1;
  }
  if (action === 'add-floor' || action === 'copy-floor') {
    const parent = action === 'copy-floor' ? p.buildings.find((x) => x.id === data.bid) : b;
    if (parent.floors.length >= 100) throw Error('Ce bâtiment contient déjà 100 niveaux.');
    const source = action === 'copy-floor' ? parent.floors.find((x) => x.id === data.fid) : null;
    added = source ? C.roomsIn(source).length : 1;
  }
  if (action === 'add-room' || action === 'copy-room') {
    if (f.rooms.length >= 200) throw Error('Ce niveau contient déjà 200 pièces.');
    added = 1;
  }
  if (C.roomsIn(p).length + added > 1000)
    throw Error('Ce dossier atteindrait la limite de 1 000 pièces.');
}

export function mutate(fn, refresh = render, before = snapshot()) {
  try {
    rememberOpening();
    fn();
    if (ctx().p) C.applyBpu(ctx().p);
    if (ctx().r) ensureRoom(ctx().r);
    refresh();
    save();
    return true;
  } catch (e) {
    restore(before);
    try {
      render();
    } catch {}
    message(e.message, true);
    return false;
  }
}
// 0.13.1 : sur petit écran, les pièces sont un bandeau toujours visible (plus de panneau à
// replier après chaque choix de pièce).
export function compactNavigation() {}
export let floorOther = false;
export function typeFloorName(on) {
  floorOther = on;
}
export function navigate(bid, fid, rid) {
  floorOther = false;
  rememberOpening();
  compactNavigation();
  selectPlace(bid, fid, rid);
  closeEditor();
  untickWalls();
  resetOpening();
  message('');
  render();
}
// 0.23.0 : onglet Humidité seulement quand le sinistre est un dégât des eaux.
export const ALL_TABS = [
  'geometry',
  'openings',
  'surfaces',
  'mobilier',
  'humidite',
  'notes',
  'summary',
];
export const isDde = (p = ctx().p) => C.missionOf(p).sinistres.includes('Dégât des eaux');
// 0.38.0 : une cage d'escalier n'a ni ouvertures ni mobilier.
export const isStair = () => ctx().r?.shape === 'stair';
export const tabsNow = () =>
  ALL_TABS.filter(
    (t) => (t !== 'humidite' || isDde()) && !(isStair() && (t === 'openings' || t === 'mobilier')),
  );
export function setTab(value) {
  if (!tabsNow().includes(value)) value = 'geometry';
  keepTab(value);
  const TABS = tabsNow();
  q('#mw-tab-humidite').hidden = !TABS.includes('humidite');
  q('#mw-tab-openings').hidden = !TABS.includes('openings');
  q('#mw-tab-mobilier').hidden = !TABS.includes('mobilier');
  qa('.steps [data-tab]:not([hidden]) .step-number').forEach(
    (n, i) => (n.textContent = String(i + 1)),
  );
  root.dataset.tab = tab;
  q('#mw-head-ceiling-tile').hidden = tab === 'summary';
  q('.side-total').hidden = tab === 'summary';
  // Visite (0.9.0, demande AvG) : un onglet = une section, le plan reste à droite. Le long
  // défilement de 0.7.0 rendait la visite longue et compliquée sur ordinateur.
  qa('[data-tab]').forEach((n) => {
    const yes = n.dataset.tab === tab;
    n.setAttribute('aria-selected', String(yes));
    q('#mw-pane-' + n.dataset.tab).hidden = !yes;
  });
  const nextTab = q('#mw-next-tab');
  if (nextTab) {
    const NAMES = {
        openings: 'Ouvertures',
        surfaces: 'Surfaces',
        mobilier: 'Mobilier',
        humidite: 'Humidité',
        notes: 'Notes',
      },
      i = TABS.indexOf(tab),
      after = i >= 0 && tab !== 'notes' ? NAMES[TABS[i + 1]] : undefined;
    nextTab.hidden = !after;
    nextTab.textContent = after ? after + ' →' : '';
    q('#mw-next-room').classList.toggle('primary', !after);
    // 0.31.0 : pendant la saisie, la pièce suivante passe par « › » ; le bouton texte ne
    // revient qu'en fin de pièce (onglet Notes) ou à la dernière pièce (« Terminer la visite »).
    q('#mw-next-room').hidden = !!after && !!nextRoomOf();
    // « + Pièce suivante » seulement en fin de pièce : le bas reste simple pendant la saisie.
    q('#mw-add-next-room').hidden = !!after || !!nextRoomOf();
  }
  if (q('#mw-journey')) renderJourney();
}
const measureChoice = document.createElement('div');
export function hideMeasureChoice() {
  measureChoice.hidden = true;
}
export function renderMeasureChoice(m) {
  q('#mw-confirm-measures').disabled =
    ctx().r.shape === 'free' &&
    (!m.freeFit ||
      C.freeLayout(ctx().r).diagonals.every((key) => ctx().r.free.diagonals?.[key] > 0));
  q('#mw-measure-choice details p').textContent =
    ctx().r.shape === 'free'
      ? 'Les longueurs mesurées sont ajustées sur un contour guidé par les angles du croquis. Sans diagonales suffisantes, plusieurs formes sont possibles : la surface reste une estimation.'
      : C.quadMode(ctx().r)
        ? 'Estimation : moyenne de A et C × moyenne de B et D. Les angles réels ne sont pas connus ; les murs utilisent leurs longueurs saisies.'
        : 'Deux rectangles sont additionnés : E × F + C × B. Cette approximation ne reproduit pas les angles réels de la pièce. Les murs utilisent chacun leur longueur saisie.';
  measureChoice.hidden = !m.warning || !!m.estimated;
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupNavigation() {
  measureChoice.id = 'mw-measure-choice';
  measureChoice.className = 'measure-choice';
  measureChoice.hidden = true;
  measureChoice.innerHTML =
    '<strong>Doute sur les mesures détecté</strong><p>Valider conserve vos mesures et calcule une estimation du sol et du plafond.</p><div class="actions"><button id="mw-confirm-measures" type="button" class="primary">Valider les mesures</button><button id="mw-review-measures" type="button">Reprendre les mesures</button></div><details><summary>Détail de l’estimation</summary><p>Deux rectangles sont additionnés : E × F + C × B. Cette approximation ne reproduit pas les angles réels de la pièce. Les murs utilisent chacun leur longueur saisie.</p></details>';
  q('#mw-errors').after(measureChoice);
  q('#mw-confirm-measures').addEventListener('click', () =>
    mutate(() => {
      const r = ctx().r;
      r.measureConfirmation = C.measureSignature(r);
    }),
  );
  q('#mw-review-measures').addEventListener('click', () => {
    setTab('geometry');
    const field = q(
      ctx().r.shape === 'free'
        ? '#mw-free-canvas'
        : C.quadMode(ctx().r)
          ? '#mw-quad-0'
          : '#mw-wall-0',
    );
    field.focus();
    field.scrollIntoView({ block: 'center' });
  });
}
