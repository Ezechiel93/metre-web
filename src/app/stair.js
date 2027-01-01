/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Cage d'escalier (0.38.0, maquettes v1 à v8 validées par AvG le 16/12/2026).
// Script classique partagé avec les autres fichiers de src/app/ (portée globale commune),
// chargé avant src/app.js ; voir docs/architecture.md.
//
// Une cage = une seule « pièce » (r.shape 'stair', données dans r.stair, calculs dans
// src/core.js). L'étage est l'axe principal : barre des niveaux (RDC, R+1…), puis la carte du
// niveau choisi (marches vers le niveau suivant, palier, murs, garde-corps et main courante,
// note). Sens du relevé au choix (« Je monte » / « Je descends »). Rien d'obligatoire.

let stairOpen = 'steps', // section ouverte de la carte du niveau (une seule à la fois)
  stairDrawing = false,
  stairStroke = null,
  stairNaming = false; // « Renommer » touché : le nom du niveau devient un champ (tablette)
const stairSketchKept = new WeakMap(); // dessins rangés par modèle, le temps de la séance
const stairDismissed = new Set(); // « Comme R+4 ? » → Non : ne plus demander pour ce niveau
const stairBox = document.createElement('div');
// Main levée : on dessine tout de suite au doigt ; sur un modèle, après « Compléter au doigt ».
const stDrawOn = (r) => stairDrawing || r.stair.model === 'libre';
const stLevel = (r) => r.stair.levels.find((x) => x.lid === r.stair.current) || r.stair.levels[0];
const stNum = (v) => (v === null || v === undefined ? '' : String(v));
const stM2 = (v) => (v === null ? '—' : fmt(v) + ' m²');
const stMl = (v) => (v === null ? '—' : fmt(v) + ' ml');
// Niveaux dans l'ordre de la visite (du bas vers le haut, ou l'inverse).
const stOrder = (s) => (s.dir === 'down' ? [...s.levels].reverse() : s.levels);
function stairPhotos(r, lv) {
  return (r.photos || []).filter(
    (ph) => ph.tag === 'niv_' + lv.lid || String(ph.tag || '').endsWith('_' + lv.lid),
  );
}
// Déjà relevé ? Les marches comptées sont celles de la volée du niveau : en descendant, celles
// saisies au niveau du dessus sont rangées ici mais ne remplissent pas ce niveau.
function stairLevelFilled(s, lv) {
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
function renderStair(r) {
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
function renderStairHead(r, m) {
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
