/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Pièce sous le toit (0.80.0) : trois hauteurs donnent rampants, murs bas et pignons ; fenêtres
// de toit déduites de leur pan. Calculs dans src/core.js (roofShape, roofWindows).

import { C, esc, fmt, q, refreshIcons, root, trashBtn } from './base.js';
import { ctx } from './state.js';
import { mutate } from './navigation.js';
import { ceilingEditor, heightEditor } from './heights.js';
import { padField } from './visit.js';
import { refreshMeasurements } from './room.js';

const roofEditor = document.createElement('details'),
  roofBox = document.createElement('div');
let roofSlopesOpen = false,
  roofOwner = null,
  roofBoxShape = '';
const ROOF_CHOICES = [
  ['une', 'Une pente', 'M12 38L88 12', 'M12 38V52H88V12'],
  ['deux', 'Deux pentes', 'M12 38L50 8L88 38', 'M12 38V52H88V38'],
  ['plat', 'Pentes + plat', 'M12 38L35 12H65L88 38', 'M12 38V52H88V38'],
];
const roofReady = (r) => ['rect', 'square'].includes(r.shape) && !C.quadMode(r);
const roofField = (key, label) =>
  '<label data-roof-wrap="' +
  key +
  '"><span>' +
  label +
  '</span><span class="unit-input"><input id="mw-roof-' +
  key +
  '" data-roof="' +
  key +
  '" type="number" min="0" max="100000" step="0.01" inputmode="decimal"><span class="unit" aria-hidden="true">m</span></span></label>';
// Champ rempli sans gêner la frappe en cours (pavé Métré ou clavier).
function roofSet(input, v) {
  if (input === document.activeElement || input === padField) return;
  input.value = v === null || v === undefined ? '' : v;
}
const roofValue = (text) => (String(text).trim() === '' ? null : C.draftNumber(text));
// Coupe de la pièce, à l'échelle dès que les hauteurs sont connues.
function roofSketch(r, k, s) {
  const known = !!s.points,
    pts = known
      ? s.points
      : {
          une: [
            [0, 1],
            [4, 2.6],
          ],
          deux: [
            [0, 1],
            [2, 2.6],
            [4, 1],
          ],
          plat: [
            [0, 1],
            [1.4, 2.6],
            [2.6, 2.6],
            [4, 1],
          ],
        }[k.type],
    span = pts[pts.length - 1][0],
    high = Math.max(...pts.map((p) => p[1])),
    u = Math.min(280 / span, 120 / high),
    x0 = 220 - (span * u) / 2,
    X = (x) => (x0 + x * u).toFixed(1),
    Y = (h) => (152 - h * u).toFixed(1),
    len = (v) => (v > 0 || v === 0 ? fmt(v) : '?'),
    top = pts.find((p) => p[1] === high),
    lastX = pts[pts.length - 1][0],
    lastH = pts[pts.length - 1][1],
    text = (x, y, t, anchor, cls = '') =>
      '<text x="' + x + '" y="' + y + '" text-anchor="' + anchor + '"' + cls + '>' + t + '</text>',
    mid = (i) => [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2],
    slope = (i, w, anchor, dx) =>
      known ? text(+X(mid(i)[0]) + dx, +Y(mid(i)[1]) - 8, fmt(w), anchor, ' class="roof-len"') : '',
    one = k.type === 'une';
  return (
    '<svg viewBox="0 0 440 186" role="img" aria-label="Pièce vue de côté, du mur ' +
    s.names[0] +
    ' au mur ' +
    s.names[1] +
    '"><path class="roof-wall" d="M' +
    X(0) +
    ' ' +
    Y(pts[0][1]) +
    'V152H' +
    X(lastX) +
    'V' +
    Y(lastH) +
    '"/><path class="roof-line" d="M' +
    pts.map(([x, h]) => X(x) + ' ' + Y(h)).join('L') +
    '"/>' +
    (one
      ? ''
      : '<path class="roof-axis" d="M' +
        X(top[0]) +
        ' ' +
        Y(high) +
        'V152"/>' +
        text(+X(top[0]) + 7, 118, len(r.h), 'start')) +
    text(+X(0) - 8, Math.min(148, +Y(pts[0][1] / 2) + 5), len(k.low1), 'end') +
    text(+X(lastX) + 8, Math.min(148, +Y(lastH / 2) + 5), len(one ? r.h : k.low2), 'start') +
    (one
      ? slope(0, s.widths?.[0], 'end', -4)
      : slope(0, s.widths?.[0], 'end', -4) +
        slope(pts.length - 2, s.widths?.[1], 'start', 4) +
        (k.type === 'plat' && known
          ? text(X(mid(1)[0]), +Y(high) - 8, fmt(k.flat), 'middle', ' class="roof-len"')
          : '')) +
    text(X(0), 176, 'Mur ' + s.names[0], 'middle') +
    text(X(lastX), 176, 'Mur ' + s.names[1], 'middle') +
    (known ? text(220, 176, fmt(span), 'middle') : '') +
    '</svg>'
  );
}
export function renderRoof(r) {
  const possible = roofReady(r),
    k = C.roofOf(r),
    // Plafond relevé pan par pan (ancienne saisie, ou pièce qui n'est pas un rectangle).
    byPanel = !possible || (!k && !r.ceiling?.roof && !!r.ceiling?.panels.length);
  if (roofOwner !== r.id) {
    roofOwner = r.id;
    roofEditor.open = !!k;
    roofSlopesOpen = !!(k && (k.s1 || k.s2));
  }
  roofEditor.hidden = !possible;
  ceilingEditor.hidden = r.shape === 'facade' || !byPanel;
  if (k) heightEditor.hidden = true;
  root.classList.toggle('has-roof', !!k);
  const choice = ROOF_CHOICES.find(([t]) => t === k?.type);
  q('#mw-roof-current').textContent = choice ? choice[1] : '';
  roofEditor
    .querySelectorAll('[data-roof-type]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.roofType === k?.type)));
  q('#mw-roof-fields').hidden = !k;
  const warning = C.ceilingWarning(r),
    note = q('#mw-roof-warning');
  note.hidden = !warning;
  note.textContent = warning
    ? 'À vérifier : ' +
      warning +
      '.' +
      (possible
        ? ' Pièce sous le toit ? Ouvrez « Pièce sous le toit » et choisissez la forme.'
        : '')
    : '';
  if (!k) return;
  const s = C.roofShape(r),
    one = k.type === 'une',
    m = C.measure(r);
  q('#mw-roof-sketch').innerHTML = roofSketch(r, k, s);
  for (const [key, label] of [
    ['low1', 'Mur bas ' + s.names[0]],
    ['low2', 'Mur bas ' + s.names[1]],
    ['s1', 'Pente ' + s.names[0] + ' mesurée'],
    ['s2', 'Pente ' + s.names[1] + ' mesurée'],
  ])
    q('[data-roof-wrap="' + key + '"] > span').textContent = label;
  q('[data-roof-wrap="low2"]').hidden = one;
  q('[data-roof-wrap="s2"]').hidden = one;
  q('[data-roof-wrap="flat"]').hidden = k.type !== 'plat';
  for (const key of ['low1', 'low2', 'flat', 's1', 's2']) roofSet(q('#mw-roof-' + key), k[key]);
  roofSet(q('#mw-roof-top'), r.h || null);
  q('#mw-roof-result').innerHTML =
    m.error || !s.widths
      ? 'Il manque une mesure pour calculer les rampants et les murs.'
      : (one ? 'Rampant' : k.type === 'plat' ? 'Rampants et plat' : 'Rampants') +
        ' <b>' +
        fmt(m.ceilingArea) +
        ' m²</b> · Murs <b>' +
        fmt(m.wallNet) +
        ' m²</b>, pignons compris';
  q('#mw-roof-side').textContent = one
    ? 'La pente part du mur ' + s.names[0] + ' · changer'
    : 'Les pentes partent des murs ' + s.names.join(' et ') + ' · changer';
  q('#mw-roof-slopes').hidden = !roofSlopesOpen;
  q('#mw-roof-measured').hidden = roofSlopesOpen;
}
function chooseRoof(type) {
  mutate(() => {
    const r = ctx().r,
      old = r.ceiling || { enabled: false, panels: [] },
      flat = (i) => {
        const h = r.wallHeights?.[C.wallKey(i)];
        return h && h[0] === h[1] && h[0] < r.h ? h[0] : null;
      };
    if (!old.roof) {
      // Reprise de ce qui était déjà relevé pan par pan : pentes mesurées, hauteurs des murs.
      const slopes = old.panels.filter((p) => p.kind === 'sloped' && p.width > 0);
      old.roof = {
        type,
        side: 0,
        low1: flat(0),
        low2: flat(2),
        flat: old.panels.find((p) => p.kind === 'horizontal' && p.width > 0)?.width ?? null,
        s1: slopes[0]?.width ?? null,
        s2: slopes[1]?.width ?? null,
      };
      roofSlopesOpen = slopes.length > 0;
    }
    old.roof.type = type;
    if (type !== 'une') old.roof.side %= 2;
    old.enabled = true;
    r.ceiling = old;
    roofEditor.open = true;
  });
}

// ── Fenêtres de toit (onglet Ouvertures) ────────────────────────────────────────────────
const roofPanChips = (r, x) =>
  C.ceilingPanels(r)
    .map(
      (p) =>
        '<button type="button" class="chip cursor-interaction" data-rw-pan="' +
        p.key +
        '" aria-pressed="' +
        (p.key === x.pan) +
        '">' +
        esc(C.panelLabel(r, p.key)) +
        '</button>',
    )
    .join('');
const roofWindowText = (r, x) =>
  C.windowReady(x)
    ? fmt(C.windowArea(x)) +
      ' m²' +
      (!r.deduct
        ? ', non déduits'
        : r.vpp
          ? ', déduits en dépose seulement'
          : ' déduits du plafond')
    : 'Hauteur prise le long de la pente. Rien n’est déduit tant qu’il manque une mesure.';
export function renderRoofWindows(r) {
  const panels = C.ceilingPanels(r),
    list = C.roofWindows(r);
  roofBox.hidden = !panels.length;
  if (!panels.length) {
    roofBoxShape = '';
    return;
  }
  const shape = JSON.stringify([
    r.id,
    panels.map((p) => p.key + p.name),
    list.map((x) => x.id + x.pan),
  ]);
  // Reconstruit seulement si la liste change : le champ en cours de saisie reste en place.
  if (shape !== roofBoxShape) {
    roofBoxShape = shape;
    const field = (x, key, label, unit) =>
      '<label>' +
      label +
      '<span class="unit-input"><input data-rw="' +
      key +
      '" type="number" min="0" max="100000" step="' +
      (unit ? '0.01' : '1') +
      '" inputmode="' +
      (unit ? 'decimal' : 'numeric') +
      '">' +
      (unit ? '<span class="unit" aria-hidden="true">' + unit + '</span>' : '') +
      '</span></label>';
    roofBox.innerHTML =
      '<button type="button" class="roof-window-add cursor-interaction" data-rw-add>+ Ajouter une fenêtre de toit</button>' +
      list
        .map(
          (x) =>
            '<div class="roof-window" data-rw-id="' +
            esc(x.id) +
            '"><div class="roof-window-head"><b>Fenêtre de toit</b>' +
            trashBtn('data-rw-remove aria-label="Retirer cette fenêtre de toit"') +
            '</div>' +
            (panels.length > 1 ? '<div class="chips">' + roofPanChips(r, x) + '</div>' : '') +
            '<div class="roof-window-fields">' +
            field(x, 'width', 'Largeur', 'm') +
            field(x, 'height', 'Hauteur', 'm') +
            field(x, 'qty', 'Nombre', '') +
            '</div><p class="muted" data-rw-text></p></div>',
        )
        .join('');
    refreshIcons();
  }
  for (const x of list) {
    const box = roofBox.querySelector('[data-rw-id="' + CSS.escape(x.id) + '"]');
    for (const key of ['width', 'height', 'qty'])
      roofSet(box.querySelector('[data-rw="' + key + '"]'), x[key] || null);
    box.querySelector('[data-rw-text]').textContent = roofWindowText(r, x);
  }
  if (list.length) q('#mw-openings .opening-empty')?.remove();
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupRoof() {
  roofEditor.id = 'mw-roof-details';
  roofEditor.className = 'advanced';
  roofEditor.innerHTML =
    '<summary>Pièce sous le toit <span id="mw-roof-current" class="muted"></span></summary><div class="roof-types">' +
    ROOF_CHOICES.map(
      ([type, label, line, wall]) =>
        '<button type="button" class="cursor-interaction" data-roof-type="' +
        type +
        '" aria-pressed="false"><svg viewBox="0 0 100 58" aria-hidden="true"><path class="roof-wall" d="' +
        wall +
        '"/><path class="roof-line" d="' +
        line +
        '"/></svg>' +
        label +
        '</button>',
    ).join('') +
    '</div><div id="mw-roof-fields" hidden><div id="mw-roof-sketch"></div><div class="roof-inputs">' +
    roofField('low1', 'Mur bas') +
    roofField('low2', 'Mur bas') +
    roofField('top', 'Au plus haut') +
    roofField('flat', 'Largeur du plat') +
    '</div><p id="mw-roof-result" aria-live="polite"></p><p class="field-help">0 si le toit descend jusqu’au sol.</p><div class="roof-links"><button type="button" id="mw-roof-side" class="link-action cursor-interaction"></button><button type="button" id="mw-roof-measured" class="link-action cursor-interaction">J’ai mesuré la pente au mètre · corriger</button><button type="button" id="mw-roof-off" class="link-action cursor-interaction">Plafond plat, pas sous le toit</button></div><div id="mw-roof-slopes" class="roof-inputs" hidden>' +
    roofField('s1', 'Pente mesurée') +
    roofField('s2', 'Pente mesurée') +
    '<p class="field-help">Du bas au haut, contre la pente. Vide = calculée.</p></div></div>';
  q('.measurement-fields').after(roofEditor);
  const warning = document.createElement('p');
  warning.id = 'mw-roof-warning';
  warning.className = 'roof-warning';
  warning.hidden = true;
  roofEditor.before(warning);
  roofEditor.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.roofType) return chooseRoof(b.dataset.roofType);
    if (b.id === 'mw-roof-side')
      mutate(() => {
        const k = ctx().r.ceiling.roof;
        k.side = (k.side + 1) % (k.type === 'une' ? 4 : 2);
      });
    else if (b.id === 'mw-roof-off') mutate(() => (ctx().r.ceiling.enabled = false));
    else if (b.id === 'mw-roof-measured') {
      roofSlopesOpen = true;
      renderRoof(ctx().r);
    }
  });
  roofEditor.addEventListener('input', (e) => {
    const key = e.target.dataset?.roof;
    if (!key) return;
    mutate(() => {
      const r = ctx().r;
      if (key === 'top') {
        r.h = C.draftNumber(e.target.value);
        q('#mw-h').value = r.h || '';
      } else r.ceiling.roof[key] = roofValue(e.target.value);
    }, refreshMeasurements);
  });
  roofBox.id = 'mw-roof-windows';
  q('.opening-choice').after(roofBox);
  roofBox.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.rwAdd !== undefined) {
      const id = C.item().id;
      const done = mutate(() => {
        const r = ctx().r,
          list = (r.ceiling.windows ||= []);
        if (list.length >= C.MAX_ROOF_WINDOWS)
          throw Error('50 fenêtres de toit maximum par pièce.');
        const pans = C.ceilingPanels(r);
        list.push({
          id,
          pan: (pans.find((p) => p.kind === 'sloped') || pans[0]).key,
          width: null,
          height: null,
          qty: 1,
        });
      });
      if (done) roofBox.querySelector('[data-rw-id="' + id + '"] [data-rw="width"]')?.focus();
      return;
    }
    const id = b.closest('[data-rw-id]')?.dataset.rwId;
    if (!id) return;
    mutate(() => {
      const k = ctx().r.ceiling;
      if (b.dataset.rwRemove !== undefined) k.windows = k.windows.filter((x) => x.id !== id);
      else if (b.dataset.rwPan) k.windows.find((x) => x.id === id).pan = b.dataset.rwPan;
    });
  });
  roofBox.addEventListener('input', (e) => {
    const key = e.target.dataset?.rw,
      id = e.target.closest('[data-rw-id]')?.dataset.rwId;
    if (!key || !id) return;
    mutate(() => {
      const x = ctx().r.ceiling.windows.find((y) => y.id === id);
      x[key] =
        key === 'qty' ? Math.round(C.draftNumber(e.target.value)) : roofValue(e.target.value);
    }, refreshMeasurements);
  });
}

export { roofEditor, roofSlopesOpen };
