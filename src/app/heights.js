/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Hauteurs particulières des murs et plafonds inclinés.

import { C, U, esc, fmt, message, q, root } from './base.js';
import { ctx, keepInHistory, rememberDeleted } from './state.js';
import { mutate } from './navigation.js';
import { refreshMeasurements } from './room.js';

let heightWall = 'wallA';
export function openHeights(r, wall) {
  heightWall = wall;
  heightEditor.open = true;
  renderWallHeights(r);
}
export const heightEditor = document.createElement('details');
const offsetField = document.createElement('label');
export function openingSlope() {
  return C.wallProfile(ctx().r, q('#mw-opening-wall').value).sloped;
}
export function renderWallHeights(r) {
  heightEditor.hidden = r.shape === 'circle';
  if (r.shape === 'circle') return;
  const g = C.geometry({ ...r, h: 1 });
  if (g.error) {
    q('#mw-height-wall').innerHTML = '';
    q('#mw-height-custom').disabled = true;
    q('#mw-height-fields').hidden = true;
    return;
  }
  const keys = g.lengths.map((_, i) => C.wallKey(i));
  if (!keys.includes(heightWall)) heightWall = keys[0];
  q('#mw-height-wall').innerHTML = keys
    .map((k) => '<option value="' + k + '">Mur ' + k.slice(4) + '</option>')
    .join('');
  q('#mw-height-wall').value = heightWall;
  q('#mw-height-custom').disabled = false;
  const custom = r.wallHeights?.[heightWall];
  q('#mw-height-custom').checked = !!custom;
  q('#mw-height-fields').hidden = !custom;
  if (!custom) return;
  q('#mw-wall-height-start').value = custom[0] || '';
  q('#mw-wall-height-end').value = custom[1] || '';
  const index = heightWall.charCodeAt(4) - 65,
    length = g.lengths[index],
    valid = custom.every((h) => h > 0),
    h1 = valid ? custom[0] : 2,
    h2 = valid ? custom[1] : 3,
    scale = Math.min(180 / length, 120 / Math.max(h1, h2)),
    x = (440 - length * scale) / 2,
    y = 170;
  q('#mw-wall-elevation').innerHTML =
    '<polygon points="' +
    [
      [x, y],
      [x, y - h1 * scale],
      [x + length * scale, y - h2 * scale],
      [x + length * scale, y],
    ]
      .map((p) => p.join(','))
      .join(' ') +
    '" fill="var(--soft)" stroke="var(--brand)" stroke-width="2"/><g stroke="var(--sub)" fill="none"><path d="M' +
    (x - 12) +
    ' ' +
    y +
    'V' +
    (y - h1 * scale) +
    ' M' +
    (x - 17) +
    ' ' +
    y +
    'h10 M' +
    (x - 17) +
    ' ' +
    (y - h1 * scale) +
    'h10 M' +
    (x + length * scale + 12) +
    ' ' +
    y +
    'V' +
    (y - h2 * scale) +
    ' M' +
    (x + length * scale + 7) +
    ' ' +
    y +
    'h10 M' +
    (x + length * scale + 7) +
    ' ' +
    (y - h2 * scale) +
    'h10"/></g><text x="12" y="100" fill="var(--ink)" style="font-size:13px"><tspan x="12">H1 · Début</tspan><tspan x="12" dy="22">' +
    (custom[0] > 0 ? fmt(custom[0]) + ' m' : 'À saisir') +
    '</tspan></text><text x="428" y="100" fill="var(--ink)" text-anchor="end" style="font-size:13px"><tspan x="428">H2 · Fin</tspan><tspan x="428" dy="22">' +
    (custom[1] > 0 ? fmt(custom[1]) + ' m' : 'À saisir') +
    '</tspan></text><text x="220" y="200" text-anchor="middle" fill="var(--ink)" style="font-size:12px">Mur ' +
    heightWall.slice(4) +
    ' · ' +
    fmt(length) +
    ' m' +
    (!valid ? ' · schéma indicatif' : '') +
    '</text>';
  q('#mw-height-orientation').textContent =
    r.shape === 'facade'
      ? 'Vue de face : H1 à gauche, H2 à droite.'
      : 'Suivez le contour du plan dans l’ordre des murs : H1 au début du mur ' +
        heightWall.slice(4) +
        ', H2 à sa fin' +
        (r.shape === 'free'
          ? ' (angle ' + (index + 1) + ' → ' + (((index + 1) % keys.length) + 1) + ')'
          : '') +
        '.';
}

let ceilingKey = 'ceiling1';
export const ceilingEditor = document.createElement('details');
let ceilingGuideKey = null,
  ceilingGuideStep = 0;
keepInHistory(
  () => ({ heightWall, ceilingKey, ceilingGuideKey, ceilingGuideStep }),
  (state) => ({ heightWall, ceilingKey, ceilingGuideKey, ceilingGuideStep } = state),
);
export function chooseCeilingPan(key) {
  ceilingKey = key;
}
// Ouvre l'éditeur du plafond sur un pan (ou sur l'ajout, sans pan).
export function openCeiling(r, key) {
  ceilingKey = key;
  ceilingEditor.open = true;
  renderCeiling(r);
  if (!key) return;
  ceilingGuideKey = null;
  renderCeiling(r);
}
const ceilingChoices = document.createElement('div');
const ceilingSides = document.createElement('div');
const ceilingGuideActions = document.createElement('div');
function chooseCeilingPart(key) {
  ceilingKey = key;
  ceilingGuideKey = null;
  renderCeiling(ctx().r);
}
function renderCeilingNavigation(r) {
  const panels = r.ceiling?.panels || [];
  ceilingChoices.hidden = panels.length > 0;
  q('#mw-ceiling-enabled').closest('label').hidden = !panels.length;
  ceilingSides.innerHTML =
    '<p class="field-help">Choisissez la partie à mesurer :</p>' +
    panels
      .map(
        (p) =>
          '<button type="button" data-ceiling-side="' +
          p.key +
          '" aria-pressed="' +
          (p.key === ceilingKey) +
          '">' +
          esc(p.name) +
          '<small>' +
          (C.panelArea(p) === null ? 'À compléter' : fmt(C.panelArea(p)) + ' m²') +
          '</small></button>',
      )
      .join('');
  q('#mw-ceiling-select').closest('label').hidden = true;
}
function renderGuidedPan(p) {
  const key = ctx().r.id + ':' + p.key;
  if (ceilingGuideKey !== key) {
    ceilingGuideKey = key;
    ceilingGuideStep = 0;
  }
  const slope = p.kind === 'sloped',
    step = ceilingGuideStep,
    panels = C.ceilingPanels(ctx().r),
    double = panels.length === 2 && panels.every((p) => p.kind === 'sloped'),
    right = double && panels[1].key === p.key;
  q('#mw-pan-width').closest('label').hidden = step !== 0;
  q('#mw-pan-length').closest('label').hidden = step !== 1;
  q('#mw-ceiling-guide-back').hidden = step === 0;
  q('#mw-ceiling-guide-next').textContent =
    step === 0
      ? 'Continuer · deuxième mesure →'
      : step === 1
        ? 'Valider cette partie'
        : 'Modifier les mesures';
  const title =
    step === 0
      ? slope
        ? '1. Mesurez du bas au haut de la pente'
        : '1. Mesurez la largeur de cette partie'
      : step === 1
        ? '2. Mesurez de l’avant au fond de la pièce'
        : 'Cette partie est mesurée';
  const instruction =
    step === 0
      ? slope
        ? 'Suivez le trait bleu avec votre mètre, directement contre le plafond.'
        : 'Mesurez la largeur du rectangle sur le plafond.'
      : step === 1
        ? 'Mesurez la longueur de cette même partie, de l’avant jusqu’au fond.'
        : panels.length > 1
          ? 'Vous pouvez choisir l’autre partie ci-dessus.'
          : 'Les mesures sont enregistrées. Passez ensuite aux ouvertures et aux surfaces.';
  const roof = double ? 'M75 125L220 45L365 125' : slope ? 'M75 125L365 45' : 'M75 70H365';
  const selected = double ? (right ? 'M220 45L365 125' : 'M75 125L220 45') : roof;
  const section =
    '<text x="220" y="22" text-anchor="middle">Pièce vue de côté</text><path d="M75 ' +
    (slope ? 125 : 70) +
    'V185H365V' +
    (slope ? (double ? 125 : 45) : 70) +
    '" fill="none" stroke="var(--sub)"/><path d="' +
    roof +
    '" fill="none" stroke="var(--line)" stroke-width="5"/><path d="' +
    selected +
    '" fill="none" stroke="var(--brand)" stroke-width="7"/><text x="220" y="210" text-anchor="middle" class="diagram-sub">Sol</text>';
  const depth =
    '<text x="220" y="22" text-anchor="middle">La même partie, de l’avant au fond</text><polygon points="70,170 175,65 365,65 260,170" fill="var(--soft)" stroke="var(--sub)"/><path d="M70 170L175 65" stroke="var(--brand)" stroke-width="7"/><text x="55" y="195">Avant</text><text x="155" y="47">Fond</text><text x="270" y="210" text-anchor="middle" class="diagram-sub">Longueur de la partie choisie</text>';
  q('#mw-pan-guide').innerHTML =
    '<p><strong>' +
    esc(p.name) +
    ' · ' +
    title +
    '</strong></p>' +
    (step < 2
      ? '<svg viewBox="0 0 440 235" role="img" aria-label="' +
        esc(title) +
        '">' +
        (step === 0 ? section : depth) +
        '</svg>'
      : '') +
    '<p class="field-help">' +
    instruction +
    '</p>' +
    (step < 2
      ? '<p class="diagram-sub">Dessin de repérage, sans échelle. Chaque côté a ses propres mesures.</p>'
      : '');
}

function activeCeilingPanel() {
  return ctx().r.ceiling?.panels.find((p) => p.key === ceilingKey);
}
function addCeilingPanel() {
  const r = ctx().r;
  r.ceiling ||= { enabled: true, panels: [] };
  if (r.ceiling.panels.length >= 16) throw Error('16 pans maximum par pièce.');
  const key = Array.from({ length: 16 }, (_, i) => 'ceiling' + (i + 1)).find(
    (k) => !r.ceiling.panels.some((p) => p.key === k),
  );
  r.ceiling.panels.push({
    key,
    name: 'Partie ' + key.slice(7),
    kind: 'sloped',
    length: 0,
    width: 0,
  });
  r.surfaces[key] = C.copy(r.surfaces.ceiling || { zones: [C.zone()] });
  if (ctx().p.uxDefaults === U.policy) U.neutralizeSurface(r.surfaces[key]);
  ceilingKey = key;
}
export function renderCeiling(r) {
  renderCeilingNavigation(r);
  if (C.roofOf(r)) return;
  q('#mw-ceiling-enabled').checked = !!r.ceiling?.enabled;
  q('#mw-ceiling-fields').hidden = !r.ceiling?.enabled;
  if (!r.ceiling?.enabled) return;
  const panels = r.ceiling.panels;
  if (!panels.some((p) => p.key === ceilingKey)) ceilingKey = panels[0]?.key;
  q('#mw-ceiling-select').innerHTML = panels
    .map(
      (p) =>
        '<option value="' +
        p.key +
        '">' +
        esc(p.name) +
        ' · ' +
        (C.panelArea(p) === null ? 'à mesurer' : fmt(C.panelArea(p)) + ' m²') +
        '</option>',
    )
    .join('');
  q('#mw-ceiling-select').value = ceilingKey || '';
  q('#mw-ceiling-add').disabled = panels.length >= 16;
  q('#mw-ceiling-remove').disabled = !panels.length;
  q('#mw-ceiling-panel-fields').hidden = !panels.length;
  const p = panels.find((p) => p.key === ceilingKey);
  if (p) {
    renderGuidedPan(p);
    q('#mw-pan-name').value = p.name;
    q('#mw-pan-kind').value = p.kind;
    q('#mw-pan-length').value = p.length || '';
    q('#mw-pan-width').value = p.width || '';
    q('#mw-pan-width-label').textContent =
      p.kind === 'sloped' ? 'Du bas au haut, contre la pente (m)' : 'Largeur de cette partie (m)';
    q('#mw-pan-area').textContent =
      C.panelArea(p) === null
        ? 'Complétez les deux mesures pour obtenir les m².'
        : fmt(p.length) +
          ' × ' +
          fmt(p.width) +
          ' = ' +
          fmt(C.panelArea(p)) +
          ' m² pour cette partie';
  }
  const m = C.measure(r);
  q('#mw-ceiling-total').textContent =
    'Total plafond et rampants : ' +
    fmt(m.ceilingArea) +
    ' m². Les supports et revêtements se règlent pour chaque pan à l’étape Surfaces.';
}
const ceilingDelete = document.createElement('dialog');

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupHeights() {
  heightEditor.id = 'mw-height-details';
  heightEditor.className = 'advanced';
  heightEditor.innerHTML =
    '<summary>Hauteurs particulières par mur</summary><p class="field-help">Pour un mur dont le haut monte ou descend en ligne droite. Choisissez le mur, puis relevez les hauteurs à ses deux extrémités. Le plafond incliné se renseigne dans « Plafond incliné / mansardé ».</p><label>Mur à mesurer<select id="mw-height-wall"></select></label><label class="check"><input id="mw-height-custom" type="checkbox">Saisir les hauteurs de ce mur</label><div id="mw-height-fields" hidden><div class="l-wall-inputs"><label>Hauteur au début H1 (m)<input id="mw-wall-height-start" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal"></label><label>Hauteur à la fin H2 (m)<input id="mw-wall-height-end" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal"></label></div><svg id="mw-wall-elevation" viewBox="0 0 440 220" role="img" aria-label="Mur vu de face, hauteur H1 au début et H2 à la fin" style="width:100%;max-height:250px"></svg><p class="field-help" id="mw-height-orientation"></p><p class="field-help">Sans cette option, le mur utilise la hauteur générale. Désactiver l’option conserve les ouvertures et les revêtements.</p></div>';
  q('#mw-h').closest('label').after(heightEditor);
  offsetField.id = 'mw-opening-offset-wrap';
  offsetField.hidden = true;
  offsetField.innerHTML =
    'Distance depuis le début H1 du mur (m)<input id="mw-opening-offset" type="number" min="0" max="100000" step="0.01" inputmode="decimal"><span class="field-help">Mesurez horizontalement de l’extrémité H1 au bord le plus proche de l’ouverture. Saisissez 0 si elle commence au bord du mur.</span>';
  q('#mw-opening-form .opening-fields').after(offsetField);
  q('#mw-height-wall').addEventListener('change', (e) => {
    heightWall = e.target.value;
    renderWallHeights(ctx().r);
  });
  q('#mw-height-custom').addEventListener('change', (e) =>
    mutate(() => {
      const r = ctx().r;
      r.wallHeights ||= {};
      if (e.target.checked) r.wallHeights[heightWall] = [0, 0];
      else delete r.wallHeights[heightWall];
    }),
  );
  ['start', 'end'].forEach((key, i) =>
    q('#mw-wall-height-' + key).addEventListener('input', (e) =>
      mutate(() => {
        ctx().r.wallHeights[heightWall][i] = C.draftNumber(e.target.value);
      }, refreshMeasurements),
    ),
  );
  ceilingEditor.id = 'mw-ceiling-details';
  ceilingEditor.className = 'advanced';
  ceilingEditor.innerHTML =
    '<summary>Plafond incliné / mansardé</summary><label class="check"><input id="mw-ceiling-enabled" type="checkbox">Mesurer un plafond en pente</label><p class="field-help">Choisissez le dessin qui ressemble à votre pièce. Pour deux pentes, relevez chaque côté séparément : leurs dimensions peuvent être différentes.</p><div id="mw-ceiling-fields" hidden><label>Partie du plafond à mesurer<select id="mw-ceiling-select"></select></label><div class="actions"><button id="mw-ceiling-add" type="button">+ Ajouter une autre partie</button><button id="mw-ceiling-remove" type="button" class="icon-action" aria-label="Supprimer ce pan" title="Supprimer ce pan">×</button></div><div id="mw-ceiling-panel-fields"><details class="pan-limits"><summary>Nom et type de cette partie</summary><label>Nom de cette partie<input id="mw-pan-name" maxlength="120"></label><label>Cette partie est…<select id="mw-pan-kind"><option value="sloped">En pente (rampant)</option><option value="horizontal">Plate (horizontale)</option></select></label></details><div id="mw-pan-guide" class="pan-guide"></div><div class="l-wall-inputs"><label><span class="measure-number">2</span> De l’avant au fond (m)<input id="mw-pan-length" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal"></label><label><span class="measure-number">1</span> <span id="mw-pan-width-label">Largeur le long de la pente (m)</span><input id="mw-pan-width" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal"></label></div><details class="pan-limits"><summary>Quelles formes sont prises en charge ?</summary><p class="field-help">Parties rectangulaires uniquement. Les fenêtres de toit se saisissent dans Ouvertures. Les parties triangulaires restent à ajouter.</p></details><p id="mw-pan-area" class="field-help"></p></div><p id="mw-ceiling-total" class="field-help"></p></div>';
  heightEditor.after(ceilingEditor);
  ceilingChoices.id = 'mw-ceiling-choices';
  ceilingChoices.innerHTML =
    '<p class="field-help">À quoi ressemble le plafond ?</p><div class="ceiling-presets"><button type="button" data-ceiling-preset="1"><svg viewBox="0 0 160 90" aria-hidden="true"><path d="M20 75V50L140 20V75Z"/><path class="roof" d="M20 50L140 20"/></svg>Une pente</button><button type="button" data-ceiling-preset="2"><svg viewBox="0 0 160 90" aria-hidden="true"><path d="M20 75V50L80 15L140 50V75Z"/><path class="roof" d="M20 50L80 15L140 50"/></svg>Deux pentes</button></div>';
  q('#mw-ceiling-fields').before(ceilingChoices);
  ceilingSides.id = 'mw-ceiling-sides';
  ceilingSides.className = 'ceiling-sides';
  q('#mw-ceiling-fields').prepend(ceilingSides);
  ceilingGuideActions.className = 'actions';
  ceilingGuideActions.id = 'mw-ceiling-guide-actions';
  ceilingGuideActions.innerHTML =
    '<button id="mw-ceiling-guide-back" type="button">← Mesure précédente</button><button id="mw-ceiling-guide-next" type="button" class="primary">Continuer</button>';
  q('#mw-pan-area').before(ceilingGuideActions);
  ceilingChoices.addEventListener('click', (event) => {
    const button = event.target.closest('[data-ceiling-preset]');
    if (!button) return;
    mutate(() => {
      const r = ctx().r;
      r.ceiling ||= { enabled: false, panels: [] };
      const untouched =
        r.ceiling.panels.length <= 1 && r.ceiling.panels.every((p) => !p.length && !p.width);
      if (r.ceiling.panels.length && !untouched) {
        r.ceiling.enabled = true;
        return;
      }
      r.ceiling.enabled = true;
      const count = +button.dataset.ceilingPreset;
      while (r.ceiling.panels.length < count) addCeilingPanel();
      r.ceiling.panels.forEach((p, i) => {
        p.kind = 'sloped';
        p.name = count === 1 ? 'Pente du plafond' : i === 0 ? 'Pente gauche' : 'Pente droite';
      });
      ceilingKey = r.ceiling.panels[0].key;
      ceilingGuideKey = null;
    });
  });
  ceilingSides.addEventListener('click', (event) => {
    const button = event.target.closest('[data-ceiling-side]');
    if (button) chooseCeilingPart(button.dataset.ceilingSide);
  });
  q('#mw-ceiling-guide-back').addEventListener('click', () => {
    ceilingGuideStep = Math.max(0, ceilingGuideStep - 1);
    renderCeiling(ctx().r);
  });
  q('#mw-ceiling-guide-next').addEventListener('click', () => {
    if (ceilingGuideStep === 2) {
      ceilingGuideStep = 0;
      renderCeiling(ctx().r);
      return;
    }
    const field = q(ceilingGuideStep === 0 ? '#mw-pan-width' : '#mw-pan-length');
    if (!Number.isFinite(+field.value) || +field.value <= 0 || +field.value > 100000) {
      message('Renseignez cette mesure avant de continuer.', true);
      field.focus();
      return;
    }
    ceilingGuideStep++;
    renderCeiling(ctx().r);
    if (ceilingGuideStep === 1) q('#mw-pan-length').focus();
  });
  q('#mw-ceiling-enabled').addEventListener('change', (e) =>
    mutate(() => {
      const r = ctx().r;
      r.ceiling ||= { enabled: false, panels: [] };
      r.ceiling.enabled = e.target.checked;
      if (r.ceiling.enabled && !r.ceiling.panels.length) addCeilingPanel();
    }),
  );
  q('#mw-ceiling-add').addEventListener('click', () => mutate(addCeilingPanel));
  q('#mw-ceiling-select').addEventListener('change', (e) => {
    ceilingKey = e.target.value;
    ceilingGuideKey = null;
    renderCeiling(ctx().r);
  });
  for (const field of ['length', 'width'])
    q('#mw-pan-' + field).addEventListener('input', (e) =>
      mutate(() => {
        activeCeilingPanel()[field] = C.draftNumber(e.target.value);
      }, refreshMeasurements),
    );
  q('#mw-pan-name').addEventListener('change', (e) =>
    mutate(() => {
      const name = e.target.value.trim();
      if (!name) throw Error('Renseignez le nom du pan.');
      activeCeilingPanel().name = name;
    }),
  );
  q('#mw-pan-kind').addEventListener('change', (e) =>
    mutate(() => (activeCeilingPanel().kind = e.target.value)),
  );
  ceilingDelete.id = 'mw-ceiling-delete';
  ceilingDelete.className = 'delete-dialog';
  ceilingDelete.innerHTML =
    '<h3>Supprimer ce pan ?</h3><p>Ses dimensions et son revêtement seront retirés. Vous pourrez annuler cette suppression avec la flèche de retour.</p><div class="delete-actions"><button id="mw-ceiling-delete-cancel">Annuler</button><button id="mw-ceiling-delete-confirm">Supprimer</button></div>';
  root.appendChild(ceilingDelete);
  q('#mw-ceiling-remove').addEventListener('click', () => ceilingDelete.showModal());
  q('#mw-ceiling-delete-cancel').addEventListener('click', () => ceilingDelete.close());
  q('#mw-ceiling-delete-confirm').addEventListener('click', () => {
    ceilingDelete.close();
    mutate(() => {
      const { p, b, f, r } = ctx();
      rememberDeleted({
        kind: 'ceilingPan',
        ids: { pid: p.id, bid: b.id, fid: f.id, rid: r.id },
        item: {
          name: activeCeilingPanel().name,
          panel: C.copy(activeCeilingPanel()),
          index: r.ceiling.panels.findIndex((p) => p.key === ceilingKey),
          surface: C.copy(r.surfaces[ceilingKey]),
          windows: C.copy((r.ceiling.windows || []).filter((x) => x.pan === ceilingKey)),
        },
      });
      r.ceiling.panels = r.ceiling.panels.filter((p) => p.key !== ceilingKey);
      if (r.ceiling.windows)
        r.ceiling.windows = r.ceiling.windows.filter((x) => x.pan !== ceilingKey);
      delete r.surfaces[ceilingKey];
    });
  });
}
