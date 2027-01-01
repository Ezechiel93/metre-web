/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Cage d'escalier (0.38.0, maquettes v1 à v8 validées par AvG le 16/12/2026).
//
// Une cage = une seule « pièce » (r.shape 'stair', données dans r.stair, calculs dans
// src/core.js). L'étage est l'axe principal : barre des niveaux (RDC, R+1…), puis la carte du
// niveau choisi (marches vers le niveau suivant, palier, murs, garde-corps et main courante,
// note). Sens du relevé au choix (« Je monte » / « Je descends »). Rien d'obligatoire.

import { C, area, fmt, q, refreshIcons } from './base.js';
import { ctx } from './state.js';
import { compactTop, narrow, smokeShown } from './visit.js';
import {
  stairFootHtml,
  stairGuardHtml,
  stairHeadHtml,
  stairLandingHtml,
  stairNoteHtml,
  stairOpeningsHtml,
  stairOptionsHtml,
  stairSameHtml,
  stairSchemaHtml,
  stairSettingsHtml,
  stairSmokeHtml,
  stairStepsHtml,
  stairStrayHtml,
  stairWallsHtml,
} from './stair-cards.js';
import { stairChip } from './stair-surfaces.js';

export let stairOpen = 'steps', // section ouverte de la carte du niveau (une seule à la fois)
  stairDrawing = false,
  stairStroke = null,
  stairNaming = false; // « Renommer » touché : le nom du niveau devient un champ (tablette)
// Ces réglages d'affichage ne changent que par ces fonctions (stair-events, stair-surfaces).
export function openStairPart(name) {
  stairOpen = name;
}
export function nameStair(on) {
  stairNaming = on;
}
export function drawStair(on) {
  stairDrawing = on;
}
export function holdStairStroke(stroke) {
  stairStroke = stroke;
}
export const stairSketchKept = new WeakMap(); // dessins rangés par modèle, le temps de la séance
export const stairDismissed = new Set(); // « Comme R+4 ? » → Non : ne plus demander pour ce niveau
export const stairBox = document.createElement('div');
// Main levée : on dessine tout de suite au doigt ; sur un modèle, après « Compléter au doigt ».
export const stDrawOn = (r) => stairDrawing || r.stair.model === 'libre';
export const stLevel = (r) =>
  r.stair.levels.find((x) => x.lid === r.stair.current) || r.stair.levels[0];
export const stNum = (v) => (v === null || v === undefined ? '' : String(v));
export const stM2 = (v) => (v === null ? '—' : fmt(v) + ' m²');
export const stMl = (v) => (v === null ? '—' : fmt(v) + ' ml');
// Niveaux dans l'ordre de la visite (du bas vers le haut, ou l'inverse).
export const stOrder = (s) => (s.dir === 'down' ? [...s.levels].reverse() : s.levels);
function stairPhotos(r, lv) {
  return (r.photos || []).filter(
    (ph) => ph.tag === 'niv_' + lv.lid || String(ph.tag || '').endsWith('_' + lv.lid),
  );
}
// Déjà relevé ? Les marches comptées sont celles de la volée du niveau : en descendant, celles
// saisies au niveau du dessus sont rangées ici mais ne remplissent pas ce niveau.
export function stairLevelFilled(s, lv) {
  const holder = C.stairFlight(s, lv)?.holder;
  return (
    (!!holder && holder.steps !== null) ||
    (lv.openings || []).length > 0 ||
    lv.guard !== null ||
    lv.rail !== null ||
    (lv.landings || []).some((x) => x.l !== null || x.w !== null) ||
    (lv.walls || []).some((x) => x.l !== null || x.h !== null)
  );
}
export function renderStair(r) {
  const on = r?.shape === 'stair';
  stairBox.hidden = !on;
  if (!on) return;
  q('#mw-pane-geometry .section-head h3').textContent = 'Cage d’escalier';
  const s = r.stair,
    lv = stLevel(r),
    x = C.stairLevelSums(s, lv),
    order = stOrder(s),
    pos = order.indexOf(lv),
    prev = order[pos - 1],
    next = order[pos + 1],
    flight = C.stairFlight(s, lv),
    fx = flight ? C.stairLevelSums(s, flight.holder) : null,
    smokeOn = smokeShown(ctx().p, { enfumage: lv.smoke }),
    photos = stairPhotos(r, lv),
    // 0.70.0 : sur la tablette, mêmes lignes et mêmes cases que les autres pièces.
    touch = compactTop(),
    none = touch ? 'à relever' : '—';
  const v = { r, s, lv, x, order, pos, prev, next, flight, fx, smokeOn, photos, touch, none };
  if (stairOpen === 'steps' && !flight) stairOpen = 'landing';
  stairBox.innerHTML =
    stairSchemaHtml(v) +
    '<div class="st-dir" role="group" aria-label="Sens du relevé"><span>Sens du relevé</span><button type="button" class="cursor-interaction" data-st-dir="up" aria-pressed="' +
    (s.dir !== 'down') +
    '">↑ Je monte</button><button type="button" class="cursor-interaction" data-st-dir="down" aria-pressed="' +
    (s.dir === 'down') +
    '">↓ Je descends</button></div>' +
    '<div class="st-floors" role="group" aria-label="Niveaux de la cage">' +
    order.map((y) => stairChip(r, y)).join('') +
    '<button type="button" class="st-chip is-add cursor-interaction" data-st-level-add="' +
    (s.dir === 'down' ? 'below' : 'above') +
    '">+ Niveau</button></div>' +
    '<div class="st-card">' +
    stairHeadHtml(v) +
    stairSameHtml(v) +
    (narrow.matches ? '' : stairSmokeHtml(v)) +
    stairStepsHtml(v) +
    stairStrayHtml(v) +
    stairLandingHtml(v) +
    stairWallsHtml(v) +
    stairOpeningsHtml(v) +
    stairGuardHtml(v) +
    stairNoteHtml(v) +
    stairOptionsHtml(v) +
    stairFootHtml(v) +
    '</div>' +
    stairSettingsHtml(v);
  if (stairNaming) {
    const n = stairBox.querySelector('.st-name [data-st="name"]');
    n?.focus();
    n?.select();
  }
  refreshIcons();
}
export function renderStairHead(r, m) {
  const st = m.stair;
  q('#mw-hero-label').textContent = 'Marches';
  q('#mw-hero-area').innerHTML = st.steps
    ? st.steps + ' <small>· ' + fmt(st.stepArea) + ' m²</small>'
    : '—';
  q('#mw-head-walls-tile').hidden = false;
  q('#mw-head-walls').innerHTML = area(st.wallArea);
  q('#mw-head-volume').innerHTML = st.landingArea ? area(st.landingArea) : '—';
  q('#mw-head-volume').previousElementSibling.textContent = 'Paliers';
  q('#mw-head-ceiling-tile').hidden = false;
  q('#mw-stat-treated').innerHTML = st.guard ? fmt(st.guard) + ' <small>ml</small>' : '—';
  q('#mw-head-ceiling-tile span').textContent = 'Garde-corps';
}
