/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Tableaux de quantités, pastilles d’onglets, plan des ouvertures, murs en série.

import { C, U, area, esc, fmt, q } from './base.js';
import { surfaceFamily } from './finitions.js';
import { bulkWalls, ctx, tab, tickWall } from './state.js';
import { isDde, mutate, setTab } from './navigation.js';
import { renderHumidite } from './diagnostics.js';
import { fixAttrs } from './visit.js';
import { previewOpening, rememberOpening } from './room.js';
import { renderStairHead } from './stair.js';

function quantityTable(item) {
  const totals = U.quantities(C, item),
    names = { sol: 'Sol', plafond: 'Plafond et rampants', murs: 'Murs' };
  return (
    '<div class="table-wrap"><table class="quantity-table"><thead><tr><th>Famille</th><th class="number">Brut mesuré m²</th><th class="number">Net après ouvertures m²</th><th class="number">Sélection à traiter m²</th></tr></thead><tbody>' +
    totals.families
      .map(
        (f) =>
          '<tr data-family="' +
          f.key +
          '"><th scope="row">' +
          names[f.key] +
          ((f.key === 'sol' && totals.estimated) || (f.key === 'plafond' && totals.ceilingEstimated)
            ? ' · estimé'
            : '') +
          '</th>' +
          ['gross', 'net', 'treated']
            .map(
              (k) =>
                '<td class="number" data-quantity="' +
                k +
                '">' +
                (f.applicable ? fmt(f[k]) : 'Sans objet') +
                '</td>',
            )
            .join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table></div>'
  );
}
// Pastilles d'état des onglets : ok = rempli, warn = à vérifier, vide = rien saisi.
function dot(id, state, label) {
  const n = q('#mw-dot-' + id);
  if (!n) return;
  n.dataset.state = state || '';
  n.closest('[role=tab]').title = label || '';
}
function renderTabDots(r, m, t) {
  dot(
    'geometry',
    m.error ? '' : m.valid && !m.estimated && !m.warning ? 'ok' : 'warn',
    m.error
      ? 'Dimensions à saisir'
      : m.valid && !m.estimated
        ? 'Mesures complètes'
        : 'Mesures à confirmer',
  );
  const n = r.openings.length + C.roofWindows(r).length;
  dot('openings', n ? 'ok' : '', n ? n + ' ouverture' + (n > 1 ? 's' : '') : 'Aucune ouverture');
  dot(
    'surfaces',
    !t.selectedZones ? '' : t.missingMaterials ? 'warn' : 'ok',
    !t.selectedZones
      ? 'Aucune surface à traiter'
      : t.missingMaterials
        ? 'Revêtements à renseigner'
        : 'Traitements renseignés',
  );
  const nm = (r.meubles || []).length;
  dot('mobilier', nm ? 'ok' : '', nm ? nm + ' meuble' + (nm > 1 ? 's' : '') : 'Aucun meuble');
  const items = [...(r.items || []), ...(r.elements || [])],
    open = items.some((x) => x.qty === null);
  dot(
    'notes',
    !items.length && !(r.notes || '').trim() ? '' : open ? 'warn' : 'ok',
    open ? 'Quantités à compléter' : items.length || r.notes ? 'Carnet rempli' : 'Carnet vide',
  );
}
export function renderUX(r) {
  const m = C.measure(r),
    t = U.quantities(C, r);
  const facade = r.shape === 'facade',
    v = C.volume(r);
  q('#mw-hero-label').textContent = facade ? 'Mur net' : 'Sol' + (m.estimated ? ' · estimé' : '');
  q('#mw-hero-area').innerHTML = area(
    m.error ? NaN : facade ? (m.valid ? m.wallNet : NaN) : m.area,
  );
  q('#mw-head-walls-tile').hidden = facade;
  q('#mw-head-walls').innerHTML = area(m.valid ? m.wallNet : NaN);
  q('#mw-head-volume').innerHTML = facade
    ? 'Sans objet'
    : v === null
      ? m.error
        ? '—'
        : 'À confirmer'
      : fmt(v) + ' <small>m³</small>';
  q('#mw-head-volume').previousElementSibling.textContent = 'Volume';
  q('#mw-head-ceiling-tile span').textContent = 'Plafond';
  if (r.shape === 'stair') renderStairHead(r, m);
  renderTabDots(r, m, t);
  if (q('#mw-tab-humidite').hidden === isDde() || (tab === 'humidite' && !isDde())) setTab(tab);
  renderHumidite(r);
  const nh = (r.humidite || []).length;
  dot('humidite', nh ? 'ok' : '', nh ? nh + ' relevé' + (nh > 1 ? 's' : '') : 'Aucun relevé');
  q('#mw-treatment-metrics').innerHTML = quantityTable(r);
  q('#mw-summary-piece').innerHTML = quantityTable(r);
  q('#mw-summary-project').innerHTML = quantityTable(ctx().p);
  const missing = t.missingMaterials && C.stepIssues(r, 'surfaces').find((e) => e.surface);
  q('#mw-material-status').innerHTML = !t.selectedZones
    ? 'Aucun traitement présumé. Sélectionnez les surfaces concernées.'
    : t.missingMaterials
      ? esc(t.missingMaterials + ' zone(s) à traiter sans revêtement.') +
        (missing
          ? ' <button type="button" class="link-action fix-link is-todo cursor-interaction"' +
            fixAttrs(ctx().b, ctx().f, r, { surface: missing.surface, index: missing.index }) +
            '>Compléter →</button>'
          : '')
      : 'Revêtements renseignés pour les zones sélectionnées.';
}
export function renderOpeningPlan() {
  const r = ctx().r;
  if (!r) return;
  const original = q('#mw-plan'),
    host = q('#mw-opening-plan-host');
  const svg = original.cloneNode(true);
  svg.querySelectorAll('[data-plan-wall],[data-closure-gap]').forEach((n) => {
    n.removeAttribute('data-plan-wall');
    n.removeAttribute('data-closure-gap');
  });
  svg
    .querySelectorAll('.plan-opening-hit, .plan-walls-data, .plan-wall-target')
    .forEach((n) => n.remove());
  svg.id = 'mw-opening-plan';
  svg.setAttribute('aria-label', 'Plan de la pièce — choisir le mur de l’ouverture');
  host.replaceChildren(svg);
  const selected = q('#mw-opening-wall').value;
  q('#mw-opening-plan-selected').textContent = selected
    ? 'Mur ' + selected.slice(4) + ' sélectionné'
    : 'Renseignez la géométrie dans Dimensions.';
  const g = C.geometry(r);
  if (g.error || original.dataset.illustration === 'true') return;
  const add = (node, key) => {
    node.dataset.openingPlanWall = key;
    node.setAttribute('class', 'opening-wall-target' + (selected === key ? ' selected' : ''));
    node.setAttribute('tabindex', '0');
    node.setAttribute('role', 'button');
    node.setAttribute('aria-label', 'Choisir le mur ' + key.slice(4));
    node.setAttribute('aria-pressed', String(selected === key));
    svg.appendChild(node);
  };
  const ns = 'http://www.w3.org/2000/svg';
  if (r.shape === 'circle') {
    const c = svg.querySelector('circle.outline');
    if (c) add(c.cloneNode(), 'wallA');
  } else if (r.shape === 'facade') {
    const p = svg.querySelector('polygon.outline');
    if (p) add(p.cloneNode(), 'wallA');
  } else {
    const outline = svg.querySelector('.outline');
    if (!outline?.points) return;
    const points = Array.from(outline.points, (p) => [p.x, p.y]);
    for (let i = 0; i < g.lengths.length; i++) {
      const a = points[i],
        b = points[(i + 1) % points.length];
      if (!a || !b) continue;
      const line = document.createElementNS(ns, 'line');
      for (const [k, v] of Object.entries({ x1: a[0], y1: a[1], x2: b[0], y2: b[1] }))
        line.setAttribute(k, v);
      add(line, C.wallKey(i));
    }
  }
}
function chooseOpeningWall(event) {
  const target = event.target.closest('[data-opening-plan-wall]');
  if (!target) return;
  if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  mutate(
    () => {
      q('#mw-opening-wall').value = target.dataset.openingPlanWall;
      rememberOpening();
    },
    () => {
      previewOpening();
      renderOpeningPlan();
    },
  );
}

export function renderBulk(m) {
  const facade = ctx().r?.shape === 'facade';
  q('#mw-bulk-mode option[value="floor"]').disabled = facade;
  q('#mw-bulk-mode option[value="ceiling"]').disabled = facade;
  // Pas d'événement « change » ici : son écouteur rappelle renderBulk (boucle sans fin,
  // corrigée en 0.22.1).
  if (facade && ['floor', 'ceiling'].includes(q('#mw-bulk-mode').value))
    q('#mw-bulk-mode').value = 'all';
  const walls = (m.rows || []).filter((s) => s.wall),
    mode = q('#mw-bulk-mode').value;
  const valid = new Set(walls.map((s) => s.key));
  bulkWalls.forEach((k) => {
    if (!valid.has(k)) tickWall(k, false);
  });
  q('#mw-bulk-checks').hidden = mode !== 'selected';
  q('#mw-bulk-checks').innerHTML = walls
    .map(
      (s) =>
        '<label class="check cursor-interaction"><input type="checkbox" data-bulk-wall="' +
        s.key +
        '"' +
        (bulkWalls.has(s.key) ? ' checked' : '') +
        '>' +
        s.label +
        '</label>',
    )
    .join('');
  q('#mw-bulk-apply').disabled = !!m.error || (mode === 'selected' && bulkWalls.size === 0);
  const bulkFam = surfaceFamily(
    mode === 'floor' ? 'floor' : mode === 'ceiling' ? 'ceiling' : 'wallA',
    ctx().r,
  );
  q('#mw-bulk-support').setAttribute('list', 'mw-supports-' + bulkFam);
  q('#mw-bulk-finish').setAttribute('list', 'mw-finishes-' + bulkFam);
  q('#mw-bulk-apply').textContent =
    mode === 'selected'
      ? 'Appliquer (' + bulkWalls.size + ')'
      : mode === 'all'
        ? 'Appliquer à tous'
        : 'Appliquer';
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupVisitTools() {
  q('#mw-opening-plan-host').addEventListener('click', chooseOpeningWall);
  q('#mw-opening-plan-host').addEventListener('keydown', chooseOpeningWall);
}
