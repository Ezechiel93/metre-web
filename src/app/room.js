/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Onglet Surfaces, ouvertures et rendu général (render).

import { C, area, esc, fmt, q, qa, refreshIcons, root } from './base.js';
import { FINISH_BY, SUPPORT_BY, surfaceFamily } from './finitions.js';
import {
  chooseZone,
  ctx,
  draftOwner,
  dropDraft,
  editOpeningId,
  editingOpening,
  editorOpen,
  finishes,
  keepDraft,
  openingDrafts,
  ownDraft,
  pickSupport,
  supportPick,
  supports,
  tab,
  zoneWall,
} from './state.js';
import {
  ensureRoom,
  floorOther,
  mutate,
  renderMeasureChoice,
  setTab,
  typeFloorName,
} from './navigation.js';
import { renderFreeEditor } from './free-plan.js';
import { openingSlope } from './heights.js';
import { renderRoofWindows } from './roof.js';
import { renderNextRoom } from './checks.js';
import { renderSusp, suspRow } from './diagnostics.js';
import {
  narrow,
  padTouch,
  renderPlacePanel,
  renderSuggestions,
  renderTree,
  renderVisitAside,
} from './visit.js';
import { renderPlan } from './plans.js';
import {
  PEN,
  allWallsHtml,
  renderSupportPop,
  supportButtonHtml,
  surfaceActionHtml,
  wallOpenKey,
  wallRowHtml,
  wallsUnfolded,
} from './supports.js';
import { renderNotes } from './notes.js';
import { renderBulk, renderOpeningPlan, renderUX } from './visit-tools.js';
import { renderStair } from './stair.js';
import { renderStairPlaces, stairRailsHtml, viewMeasure } from './stair-surfaces.js';
import { omRenderBar, omRepaint } from './opening-move.js';
import { renderVisitPhotos } from './photos.js';
import { renderNudge } from './backup.js';
import { renderSummary } from './exports.js';
import { renderJourney } from './journey.js';
import { renderDeletionControls, renderEmpty } from './deletion.js';

let supportRoom = null;
export function renderSurfaces(r, m) {
  // Cage d'escalier : seulement les surfaces du niveau choisi (on sait toujours où on est).
  m = viewMeasure(r, m);
  renderStairPlaces(r);
  if (r?.id !== supportRoom) pickSupport(null);
  supportRoom = r?.id;
  renderBulk(m);
  const firstWall = m.rows.find((x) => /^wall/.test(x.key))?.key;
  const wallRows = m.rows.filter((x) => /^wall/.test(x.key));
  const grouped = wallRows.length > 1;
  const unfold = grouped && wallsUnfolded(r, wallRows);
  if (grouped && !unfold && /^wall/.test(supportPick || '')) pickSupport(null);
  // 0.48.0 : tablette en vertical, un mur ouvert à la fois, les autres sur une ligne.
  // 0.60.0 (AvG, lot C piste 1) : sur la tablette debout, une ligne par surface et une
  // pastille d'action (la feuille de choix s'ouvre au toucher).
  const pill = narrow.matches,
    compact = grouped && unfold && pill,
    openWall = compact ? wallOpenKey(r) : null;
  q('#mw-surfaces').innerHTML =
    m.rows
      .map((s) => {
        const isWall = grouped && /^wall/.test(s.key);
        const before =
          s.key === firstWall && grouped
            ? allWallsHtml(m, wallRows, unfold, pill).replace(
                /<\/div>$/,
                unfold ? '</div>' : suspRow(r, 'walls', true) + '</div>',
              )
            : '';
        const n = s.zones.filter((z) => z.treat).length;
        if (isWall && compact && s.key !== openWall) return before + wallRowHtml(r, s);
        const description =
          s.zones.length === 1
            ? [s.zones[0].support, s.zones[0].finish].filter(Boolean).map(esc).join(' · ')
            : s.zones.length +
              ' revêtements · ' +
              s.zones.map((z) => esc(z.finish || 'À renseigner')).join(' / ');
        return (
          before +
          (isWall && compact ? wallRowHtml(r, s, true) : '') +
          '<div class="surface-tile' +
          (n ? ' is-treated' : '') +
          (isWall ? ' is-wall-detail' : '') +
          (isWall && compact ? ' is-wall-open' : '') +
          (pill ? ' is-compact' : '') +
          '" data-surface-key="' +
          s.key +
          '"' +
          (isWall && !unfold ? ' hidden' : '') +
          '>' +
          '<label class="check cursor-interaction"><input type="checkbox" data-surface-treat="' +
          s.key +
          '" aria-label="Traiter ' +
          s.label +
          '"' +
          (n === s.zones.length ? ' checked' : '') +
          '>' +
          s.label +
          '</label><strong class="surface-area">' +
          area(s.zones.every((z) => z.valid) ? s.net : NaN) +
          '</strong><div class="surface-description">' +
          description +
          (n > 0 && n < s.zones.length ? '<br>Partiellement à traiter' : '') +
          '</div>' +
          surfaceActionHtml(s, pill) +
          supportButtonHtml(s) +
          suspRow(r, s.key) +
          '</div>'
        );
      })
      .join('') + stairRailsHtml(r, pill) ||
    '<div class="muted">' +
      (r?.shape === 'stair'
        ? 'Rien de mesuré à ce niveau : commencez par l’onglet Mesures.'
        : 'Renseignez les dimensions de la pièce.') +
      '</div>';
  renderSupportPop(r, m);
  renderSusp(r);
  qa('[data-surface-treat]').forEach((n) => {
    const zones = r.surfaces[n.dataset.surfaceTreat].zones;
    n.indeterminate = zones.some((z) => z.treat) && !zones.every((z) => z.treat);
  });
  q('#mw-surface-calculations').innerHTML = m.rows
    .map(
      (s) =>
        '<tr><td>' +
        s.label +
        '</td><td class="number">' +
        fmt(s.gross) +
        '</td><td class="number">' +
        fmt(s.deduction) +
        '</td><td class="number">' +
        fmt(s.net) +
        '</td><td class="number">' +
        fmt(s.treated) +
        '</td></tr>',
    )
    .join('');
  const choices = m.rows;
  if (!choices.some((s) => s.key === zoneWall)) chooseZone(choices[0]?.key || 'wallA');
  q('#mw-zone-wall').innerHTML = choices
    .map((s) => '<option value="' + s.key + '">' + s.label + '</option>')
    .join('');
  q('#mw-zone-wall').value = zoneWall;
  const surf = choices.find((s) => s.key === zoneWall);
  q('#mw-zones-panel').hidden = !editorOpen || !surf;
  q('#mw-zone-add').disabled = !surf?.wall;
  q('#mw-zone-add').hidden = !surf?.wall;
  q('#mw-zone-add').textContent =
    surf?.zones.length > 1 ? '+ Ajouter une zone en hauteur' : '+ Plusieurs revêtements sur ce mur';
  q('#mw-zone-rows').innerHTML = surf
    ? surf.zones
        .map((z, i) => {
          const multiple = surf.zones.length > 1;
          const label = multiple
            ? surf.zones.length === 2
              ? i === 0
                ? 'Bas du mur'
                : 'Haut du mur'
              : 'Zone ' + (i + 1)
            : 'Toute la surface';
          return (
            '<div class="zone-row"><div class="zone-title"><strong>' +
            label +
            '</strong><span>' +
            fmt(z.valid ? z.net : NaN) +
            (r.vpp ? ' m²' : ' m² nets') +
            '</span></div><label>Revêtement<input data-zone-field="finish" data-zone-index="' +
            i +
            '" list="mw-finishes-' +
            surfaceFamily(zoneWall, r) +
            '" maxlength="120" value="' +
            esc(z.finish) +
            '" placeholder="Choisir ou écrire…"></label>' +
            // 0.39.0 (AvG) : au doigt, le revêtement se choisit en un toucher, sans clavier.
            (padTouch()
              ? '<div class="zone-chips">' +
                [...FINISH_BY[surfaceFamily(zoneWall, r)], ...finishes]
                  .map(
                    (v) =>
                      '<button type="button" class="cursor-interaction" data-zone-pick="' +
                      i +
                      '" data-value="' +
                      esc(v) +
                      '" aria-pressed="' +
                      (v === z.finish) +
                      '">' +
                      esc(v) +
                      '</button>',
                  )
                  .join('') +
                '</div>'
              : '') +
            // 0.10.3 (AvG) : le revêtement compte ; le support est facultatif. 0.18.0 : toujours
            // affiché à côté du revêtement (replié, il tombait de travers sur PC).
            '<label>Support <small class="muted">(facultatif)</small><input data-zone-field="support" data-zone-index="' +
            i +
            '" list="mw-supports-' +
            surfaceFamily(zoneWall, r) +
            '" maxlength="120" value="' +
            esc(z.support) +
            '" placeholder="' +
            (/^wall/.test(zoneWall) ? 'Ex. BA13, plâtre, brique…' : 'Ex. chape, plancher, BA13…') +
            '"></label>' +
            (multiple
              ? '<div class="zone-extra"><label class="height-zone">' +
                ((surf.profile.sloped || surf.profile.points) && i === surf.zones.length - 1
                  ? 'Hauteur maximale restante (m)'
                  : 'Hauteur (m)') +
                (i === surf.zones.length - 1
                  ? '<input value="' +
                    fmt(z.height) +
                    '" readonly aria-label="Hauteur restante calculée"><span class="muted">Reste calculé</span>'
                  : '<input data-zone-field="height" data-zone-index="' +
                    i +
                    '" type="number" step="0.01" min="0.01" inputmode="decimal" value="' +
                    (z.height || '') +
                    '">') +
                '</label><label class="check"><input data-zone-field="treat" data-zone-index="' +
                i +
                '" type="checkbox"' +
                (z.treat ? ' checked' : '') +
                '>À traiter</label><button data-remove-zone="' +
                i +
                '" class="icon-action trash-action cursor-interaction" aria-label="Supprimer la zone ' +
                (i + 1) +
                '" data-tooltip="Retirer cette zone"><i data-lucide="trash-2" aria-hidden="true"></i></button></div>'
              : '') +
            '</div>'
          );
        })
        .join('')
    : '';
  q('#mw-zone-total').textContent =
    surf?.wall && surf.zones.length > 1
      ? 'Du bas vers le haut · total ' +
        fmt(surf.profile.max) +
        ' m' +
        (surf.profile.sloped || surf.profile.points
          ? ' au point le plus haut ; bandes horizontales découpées par la pente'
          : '')
      : 'Saisie libre acceptée';
  refreshIcons();
}
export function openingText() {
  const type = q('#mw-opening-type').value;
  const what =
    type === 'Porte'
      ? 'la porte'
      : type === 'Fenêtre'
        ? 'la fenêtre'
        : type === 'Porte-fenêtre'
          ? 'la porte-fenêtre'
          : 'l’ouverture';
  q('#mw-opening-form-title').textContent = editingOpening ? 'Modifier' : 'Ajouter';
  q('#mw-opening-submit').textContent = editingOpening ? 'Enregistrer' : 'Ajouter ' + what;
}
export function previewOpening() {
  omRepaint();
  q('#mw-opening-offset-wrap').hidden = !openingSlope();
  const read = (k) => {
      const v = q('#mw-opening-' + k).value.trim();
      return v === '' ? NaN : Number(v);
    },
    o = {
      wall: q('#mw-opening-wall').value,
      type: q('#mw-opening-type').value,
      width: read('width'),
      height: read('height'),
      bottom: read('bottom'),
      qty: read('qty'),
    };
  if (openingSlope()) o.offset = read('offset');
  q('#mw-opening-on-floor').setAttribute('aria-pressed', String(o.bottom === 0));
  // Lecture en direct : ce que l’appli va enregistrer, cm convertis compris.
  const filled = o.width > 0 && o.height > 0 && o.bottom >= 0;
  const r = ctx().r,
    g = r && filled && o.wall ? C.geometry(r) : null,
    length = g && !g.error ? g.lengths[o.wall.charCodeAt(4) - 65] : NaN,
    cm = g && !g.error ? C.openingInCm(r, o, length) : null,
    v = cm ? cm.opening : o,
    n = Number.isInteger(o.qty) && o.qty > 0 ? o.qty : 1;
  q('#mw-opening-preview').textContent = filled
    ? fmt(v.width * v.height * n) +
      (r?.vpp ? ' m² (non déduits en décontamination)' : ' m² à déduire')
    : '';
  const readLine = q('#mw-opening-read');
  readLine.classList.toggle('is-converted', !!cm);
  if (!filled) {
    readLine.textContent = '';
    return;
  }
  let issue = g && !g.error && !cm ? C.openingFitIssue(r, o, length) : null;
  // Saisie en cm qui ne tient pas même convertie : expliquer avec les valeurs converties.
  if (issue && ['width', 'height', 'bottom'].some((k) => o[k] >= 10)) {
    const fixed = { ...o };
    for (const k of ['width', 'height', 'bottom', 'offset'])
      if (fixed[k] >= 10) fixed[k] = Math.round(fixed[k]) / 100;
    issue =
      'Lu en cm : ' +
      fmt(fixed.width) +
      ' × ' +
      fmt(fixed.height) +
      ' m, bas à ' +
      fmt(fixed.bottom) +
      ' m. ' +
      (C.openingFitIssue(r, fixed, length) || '');
  }
  readLine.classList.toggle('is-issue', !!issue);
  if (issue) q('#mw-opening-preview').textContent = '';
  readLine.textContent = issue
    ? issue
    : (cm ? 'Lu en cm → ' : 'Enregistré : ') +
      fmt(v.width) +
      ' × ' +
      fmt(v.height) +
      ' m, ' +
      (v.bottom === 0 ? 'au sol' : 'bas à ' + fmt(v.bottom) + ' m du sol') +
      (n > 1 ? ', ×' + n : '');
}
export function rememberOpening() {
  const r = ctx().r;
  if (!r || draftOwner !== r.id || q('#mw-opening-form').hidden) return;
  const draft = {
    type: q('#mw-opening-type').value,
    wall: q('#mw-opening-wall').value,
    editing: editingOpening || '',
  };
  for (const key of ['width', 'height', 'bottom', 'qty', 'offset'])
    draft[key] = q('#mw-opening-' + key).value;
  keepDraft(r.id, draft);
}
export function resetOpening(discard = false) {
  if (discard && ctx().r) dropDraft(ctx().r.id);
  editOpeningId(null);
  ownDraft(null);
  q('#mw-opening-form').hidden = true;
  q('#mw-opening-error').textContent = '';
  openingText();
}
function restoreOpening(r) {
  if (draftOwner === r.id) return;
  ownDraft(r.id);
  const d = openingDrafts[r.id];
  editOpeningId(d?.editing || null);
  q('#mw-opening-form').hidden = !d;
  q('#mw-opening-error').textContent = '';
  if (d) {
    q('#mw-opening-type').value = d.type;
    if (d.wall && !Array.from(q('#mw-opening-wall').options).some((o) => o.value === d.wall))
      q('#mw-opening-wall').add(new Option('Mur ' + d.wall.slice(4) + ' — absent du plan', d.wall));
    q('#mw-opening-wall').value = d.wall || q('#mw-opening-wall').value;
    for (const key of ['width', 'height', 'bottom', 'qty', 'offset'])
      q('#mw-opening-' + key).value = d[key] ?? '';
  }
  openingText();
}
export function openOpening(type) {
  mutate(() => {
    rememberOpening();
    const d = openingDrafts[ctx().r.id];
    editOpeningId(null);
    ownDraft(ctx().r.id);
    q('#mw-opening-type').value = type;
    for (const key of ['width', 'height', 'bottom', 'qty', 'offset'])
      q('#mw-opening-' + key).value =
        d?.[key] ?? (key === 'qty' ? '1' : key === 'bottom' && type === 'Porte' ? '0' : '');
    q('#mw-opening-form').hidden = false;
    q('#mw-opening-error').textContent = '';
    rememberOpening();
  });
  // Le bouton suit le type choisi (vu par AvG : « Fenêtre » avec « Ajouter la porte »).
  openingText();
  previewOpening();
  q('#mw-opening-width').focus();
}

function renderOpenings(r, m) {
  q('#mw-deduct').checked = r.deduct;
  // 0.81.0 : la règle du BPU remplace la case (elle reste visible si on l'avait décochée).
  q('#mw-deduct').closest('.toolbar').hidden = !!r.vpp && r.deduct;
  q('#mw-vpp').hidden = !r.vpp;
  const prev = q('#mw-opening-wall').value;
  q('#mw-opening-wall').innerHTML = m.rows
    .filter((s) => s.wall)
    .map((s) => '<option value="' + s.key + '">' + s.label + '</option>')
    .join('');
  if (m.rows.some((s) => s.key === prev)) q('#mw-opening-wall').value = prev;
  restoreOpening(r);
  q('#mw-opening-submit').disabled = !!m.error;
  q('#mw-openings').innerHTML =
    r.openings
      .map(
        (o) =>
          '<div class="opening-item" data-opening-pick="' +
          esc(o.id) +
          '"><div><h4>' +
          esc(o.type) +
          ' · Mur ' +
          o.wall.slice(4) +
          (o.qty > 1 ? ' · ×' + o.qty : '') +
          '</h4><div class="muted">' +
          fmt(o.width) +
          ' × ' +
          fmt(o.height) +
          ' m' +
          (o.bottom ? ' · bas à ' + fmt(o.bottom) + ' m du sol' : '') +
          '</div></div><div class="opening-side"><strong>' +
          fmt(C.openingArea(o)) +
          ' m²</strong><div class="opening-item-actions"><button data-opening-edit="' +
          o.id +
          '" class="quiet edit-action cursor-interaction">' +
          PEN +
          'Modifier</button><button data-opening-remove="' +
          o.id +
          '" class="icon-action trash-action cursor-interaction" aria-label="Retirer ' +
          esc(o.type) +
          ' sur le mur ' +
          o.wall.slice(4) +
          '" data-tooltip="Retirer cette ouverture"><i data-lucide="trash-2" aria-hidden="true"></i></button></div></div></div>',
      )
      .join('') || '<div class="opening-empty">Aucune ouverture.</div>';
  q('#mw-opening-total').textContent = r.deduct
    ? 'Total déduit : ' + fmt(m.valid ? m.rows.reduce((a, x) => a + x.deduction, 0) : NaN) + ' m²'
    : 'Déduction désactivée';
  renderRoofWindows(r);
  previewOpening();
  renderOpeningPlan();
  refreshIcons();
}
export function refreshMeasurements() {
  const { p, b, f, r } = ctx();
  ensureRoom(r);
  const m = C.measure(r);
  const untouched = !(r.l > 0) && !(r.w > 0) && !(r.h > 0) && !r.free?.points?.length;
  q('#mw-errors').textContent =
    m.error === 'Dimensions positives requises.'
      ? untouched
        ? ''
        : 'Renseignez les dimensions et la hauteur de la pièce.'
      : m.error || [m.warning, ...m.issues].filter(Boolean).join(' ');
  renderMeasureChoice(m);
  q('#mw-stat-floor').innerHTML =
    area(m.error ? NaN : m.area) + (m.estimated ? ' <small>estimés</small>' : '');
  q('#mw-stat-ceiling').innerHTML =
    area(m.error ? NaN : m.ceilingArea) +
    (m.estimated && !r.ceiling?.enabled ? ' <small>estimés</small>' : '');
  q('#mw-stat-walls').innerHTML = area(m.valid ? m.wallNet : NaN);
  // 0.19.0 (AvG) : plus de total « À traiter » mélangeant sol, murs et plafond.
  q('#mw-stat-treated').innerHTML =
    r.shape === 'facade' ? 'Sans objet' : area(m.error ? NaN : m.ceilingArea);
  renderTree();
  // Pièce vide puis longueur et largeur saisies : le plan calculé remplace la zone de dessin.
  if (r.shape !== 'free') renderFreeEditor(r);
  renderPlan(r, m);
  renderSurfaces(r, m);
  renderOpenings(r, m);
  omRenderBar();
  renderSummary(p, b, f);
  renderDeletionControls();
  renderUX(r);
  renderNotes(r, m);
  renderNextRoom();
  renderVisitAside(r);
  renderVisitPhotos(r);
  if (r) renderSuggestions(r);
  setTab(tab);
  refreshIcons();
}

export function render() {
  renderJourney();
  renderNudge();
  const { p, b, f, r } = ctx();
  if (r) {
    q('#mw-shape-current').textContent = {
      rect: 'Rectangle',
      square: 'Carré',
      circle: 'Rond',
      l: 'En L',
      facade: 'Façade / mur',
      free: 'Libre',
      stair: 'Cage d’escalier',
    }[r.shape];
    if (r.shape !== 'rect' && r.shape !== 'stair') q('#mw-shape-methods').open = true;
    else if (C.quadMode(r)) q('#mw-shape-methods').open = true;
  }
  q('.project-identity').hidden = !p;
  if (!r) {
    renderEmpty();
    return;
  }
  q('#mw-empty-state').hidden = true;
  q('#mw-context-label').textContent =
    r.shape === 'facade'
      ? 'Relevé du mur isolé'
      : r.shape === 'stair'
        ? 'Relevé de la cage d’escalier'
        : 'Relevé de la pièce';
  q('#mw-head-ceiling-tile').hidden = false;
  q('.steps').hidden = false;
  if (r.shape === 'l' && !Array.isArray(r.lWalls)) r.lWalls = C.lWallValues(r);
  ensureRoom(r);
  const m = C.measure(r);
  q('#mw-title').textContent = r.name;
  q('#mw-breadcrumb').textContent = [b.name, f.name].filter(Boolean).join('  /  ');
  q('#mw-building-name').value = b.name;
  q('#mw-floor-name').value = f.name;
  q('#mw-room-name').value = r.name;
  q('#mw-project-name').value = p.name;
  q('#mw-room-type').value = r.type;
  ['l', 'w', 'h'].forEach((k) => (q('#mw-' + k).value = r[k] || ''));
  q('#mw-quad-toggle-wrap').hidden = !['rect', 'square'].includes(r.shape);
  q('#mw-quad-toggle').checked = C.quadMode(r);
  q('#mw-quad-fields').hidden = !C.quadMode(r);
  if (C.quadMode(r)) r.quadWalls.forEach((v, i) => (q('#mw-quad-' + i).value = v || ''));
  renderFreeEditor(r);
  q('.dimension-inputs').hidden = ['l', 'free'].includes(r.shape) || C.quadMode(r);
  if (r.shape === 'l') {
    r.lWalls.forEach((v, i) => (q('#mw-wall-' + i).value = v || ''));
    qa('[data-l-orientation]').forEach((n) =>
      n.setAttribute('aria-pressed', String(+n.dataset.lOrientation === (r.lOrientation || 0))),
    );
  }
  q('#mw-l-label').textContent =
    r.shape === 'facade'
      ? 'Longueur du mur'
      : r.shape === 'circle'
        ? 'Diamètre'
        : r.shape === 'square'
          ? 'Côté'
          : r.shape === 'l'
            ? 'Longueur totale'
            : 'Longueur';
  q('#mw-w-label').textContent = r.shape === 'l' ? 'Largeur totale' : 'Largeur';
  q('#mw-w-wrap').hidden = ['circle', 'square', 'facade'].includes(r.shape);
  q('#mw-cut').hidden = r.shape !== 'l';
  root.dataset.shape = r.shape;
  qa('[data-shape]').forEach((n) =>
    n.setAttribute('aria-pressed', String(n.dataset.shape === r.shape)),
  );
  const untouched = !(r.l > 0) && !(r.w > 0) && !(r.h > 0) && !r.free?.points?.length;
  q('#mw-errors').textContent =
    m.error === 'Dimensions positives requises.'
      ? untouched
        ? ''
        : 'Renseignez les dimensions et la hauteur de la pièce.'
      : m.error || [m.warning, ...m.issues].filter(Boolean).join(' ');
  renderMeasureChoice(m);
  q('#mw-stat-floor').innerHTML =
    area(m.error ? NaN : m.area) + (m.estimated ? ' <small>estimés</small>' : '');
  q('#mw-stat-ceiling').innerHTML =
    area(m.error ? NaN : m.ceilingArea) +
    (m.estimated && !r.ceiling?.enabled ? ' <small>estimés</small>' : '');
  q('#mw-stat-walls').innerHTML = area(m.valid ? m.wallNet : NaN);
  // 0.19.0 (AvG) : plus de total « À traiter » mélangeant sol, murs et plafond.
  q('#mw-stat-treated').innerHTML =
    r.shape === 'facade' ? 'Sans objet' : area(m.error ? NaN : m.ceilingArea);
  renderTree();
  renderStair(r);
  renderPlan(r, m);
  renderSurfaces(r, m);
  renderOpenings(r, m);
  omRenderBar();
  renderSummary(p, b, f);
  renderDeletionControls();
  const options = (list) =>
    [...new Set(list)].map((v) => '<option value="' + esc(v) + '"></option>').join('');
  for (const fam of Object.keys(FINISH_BY)) {
    q('#mw-supports-' + fam).innerHTML = options([...SUPPORT_BY[fam], ...supports]);
    q('#mw-finishes-' + fam).innerHTML = options([...FINISH_BY[fam], ...finishes]);
  }
  renderUX(r);
  renderNotes(r, m);
  renderNextRoom();
  renderVisitAside(r);
  renderVisitPhotos(r);
  if (r) renderSuggestions(r);
  setTab(tab);
  refreshIcons();
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupRoom() {
  q('#mw-opening-on-floor').addEventListener('click', () => {
    mutate(
      () => {
        q('#mw-opening-bottom').value = '0';
        rememberOpening();
      },
      () => previewOpening(),
    );
    q('#mw-opening-bottom').focus();
  });
  q('#mw-floor-preset').addEventListener('change', (e) => {
    const v = e.target.value;
    typeFloorName(v === '__autre');
    if (floorOther) {
      renderPlacePanel();
      q('#mw-floor-name').focus();
      return;
    }
    mutate(() => (ctx().f.name = v));
  });
  ['#mw-project-name', '#mw-building-name', '#mw-floor-name', '#mw-room-name'].forEach(
    (selector) => {
      q(selector).addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        }
      });
    },
  );
}
