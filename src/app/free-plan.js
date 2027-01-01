/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Plan à main levée (contour libre).

import { C, esc, fmt, message, q, root } from './base.js';
import { ctx, keepInHistory, rememberDeleted, snapshot } from './state.js';
import { ensureRoom, mutate } from './navigation.js';
import { wallStateMarkup } from './plans.js';
import { refreshMeasurements, render } from './room.js';
import { spIsWindow } from './site-plan-geometry.js';
import { omShown, omSpanPoints, omStart, openingHits } from './opening-move.js';

let freeSelected = -1,
  freeDrag = null,
  freeRoomId = null;
keepInHistory(
  () => ({ freeSelected, freeRoomId }),
  (state) => {
    ({ freeSelected, freeRoomId } = state);
    freeDrag = null;
  },
);
export function unselectFree() {
  freeSelected = -1;
}
const freeGridStep = 20;
const freeGridOption = document.createElement('label');
const freeGridHelp = document.createElement('p');
function freeData() {
  const r = ctx().r;
  if (!r.free) r.free = { points: [], closed: false, diagonals: {} };
  return r.free;
}
function invalidateFree() {
  delete ctx().r.measureConfirmation;
}
function freeChange(fn) {
  mutate(() => {
    invalidateFree();
    fn(freeData());
  });
}
function freeTopology(index, remove) {
  const r = ctx().r,
    data = freeData(),
    old = data.points.length;
  if (!remove && old >= 16) {
    message('Le dessin libre est limité à 16 angles.', true);
    return;
  }
  // Keep each surviving wall's materials and openings attached to its starting vertex.
  const map = (i) =>
    remove ? (i === index ? null : i > index ? i - 1 : i) : i >= index ? i + 1 : i;
  const surfaces = {};
  for (const [key, value] of Object.entries(r.surfaces)) {
    if (!key.startsWith('wall')) {
      surfaces[key] = value;
      continue;
    }
    const next = map(key.charCodeAt(4) - 65);
    if (next !== null) surfaces[C.wallKey(next)] = value;
  }
  r.surfaces = surfaces;
  r.openings = r.openings.flatMap((o) => {
    const next = map(o.wall.charCodeAt(4) - 65);
    return next === null ? [] : [{ ...o, wall: C.wallKey(next) }];
  });
  if (r.wallHeights) {
    const heights = {};
    for (const [key, value] of Object.entries(r.wallHeights)) {
      const next = map(key.charCodeAt(4) - 65);
      if (next !== null) heights[C.wallKey(next)] = value;
    }
    r.wallHeights = heights;
    const previous = C.wallKey(
      (index - 1 + (remove ? old - 1 : old + 1)) % (remove ? old - 1 : old + 1),
    );
    if (r.wallHeights[previous]) r.wallHeights[previous] = [0, 0];
  }
  if (remove) data.points.splice(index, 1);
  else {
    const a = data.points[(index - 1 + old) % old],
      b = data.points[index % old];
    data.points.splice(index, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, length: 0 });
  }
  if (data.points.length)
    data.points[(index - 1 + data.points.length) % data.points.length].length = 0;
  if (data.points.length < 3) data.closed = false;
  data.diagonals = {};
  freeSelected = Math.min(index, data.points.length - 1);
  invalidateFree();
}
const freeDelete = document.createElement('dialog');
let freeShowShapes = false;
// Canevas du contour libre : murs nommés A, B, C… avec leur longueur dès qu'elle est saisie.
// Numéros d'angles seulement quand des diagonales sont à mesurer (contour non orthogonal).
// Ouvertures posées sur le plan : un trait épais sur le mur, à sa distance réelle (ou centré si
// la distance n'est pas relevée). Portes en orange, fenêtres en bleu clair.
// 0.63.0 (AvG 21/12) : dessinées PAR-DESSUS les murs colorés (elles étaient cachées dessous), en
// cadre comme sur le plan d'ensemble : porte orange, fenêtre bleue. L'ouverture en cours de
// saisie suit le formulaire (mur, largeur) et elle est entourée de jaune.
export function openingMarks(r, points, lengths) {
  return '<g class="plan-openings">' + openingMarksInner(r, points, lengths) + '</g>';
}
export function openingMarksInner(r, points, lengths) {
  let html = '';
  for (const o of omShown(r)) {
    const i = String(o.wall || '').charCodeAt(4) - 65,
      a = points[i],
      b = points[(i + 1) % points.length],
      L = lengths[i];
    if (!a || !b || !(L > 0) || !(o.width > 0)) continue;
    const [x1, y1, x2, y2] = omSpanPoints([...a, ...b, L], omStart(o, L), Math.min(o.width, L)),
      kind = spIsWindow(o.type) || /porte-fen/i.test(o.type) ? 'window' : 'door',
      line = (cls) =>
        '<line class="' +
        cls +
        '" data-opening-id="' +
        esc(o.id || '') +
        '" x1="' +
        x1 +
        '" y1="' +
        y1 +
        '" x2="' +
        x2 +
        '" y2="' +
        y2 +
        '"';
    html +=
      (o.current ? line('plan-opening-current') + '/>' : '') +
      line('plan-opening-edge ' + kind) +
      '/>' +
      line('plan-opening ' + kind) +
      '><title>' +
      esc(o.type + ' ' + fmt(o.width) + ' m' + (o.qty > 1 ? ' × ' + o.qty : '')) +
      '</title></line>';
  }
  return html;
}
// Contour à angles droits entièrement coté : le croquis est remis à l'échelle des mesures, pour
// que le plan de la pièce soit juste (réutilisable tel quel dans un rapport de visite).
function toScale(r) {
  const data = r.free,
    pts = data?.points || [];
  const ortho = pts.every((p, i) => {
    const b = pts[(i + 1) % pts.length];
    return p.x === b.x || p.y === b.y;
  });
  if (!data?.closed || !ortho) return;
  const g = C.geometry({ ...r, h: 1 });
  if (g.error || !g.freeExact) return;
  // Marche le long des directions du croquis avec les longueurs mesurées (même ordre d'angles).
  const walk = [[0, 0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i],
      b = pts[i + 1],
      d = Math.hypot(b.x - a.x, b.y - a.y) || 1,
      last = walk.at(-1);
    walk.push([
      last[0] + ((b.x - a.x) / d) * pts[i].length,
      last[1] + ((b.y - a.y) / d) * pts[i].length,
    ]);
  }
  const xs = walk.map((p) => p[0]),
    ys = walk.map((p) => p[1]),
    minX = Math.min(...xs),
    minY = Math.min(...ys),
    spanX = Math.max(...xs) - minX || 1,
    spanY = Math.max(...ys) - minY || 1,
    k = Math.min(520 / spanX, 300 / spanY),
    ox = (600 - spanX * k) / 2,
    oy = (360 - spanY * k) / 2;
  walk.forEach(([x, y], i) => {
    pts[i].x = Math.round(ox + (x - minX) * k);
    pts[i].y = Math.round(oy + (y - minY) * k);
  });
}
// Pièce encore vide, en rectangle par défaut : le plan sert directement de zone de dessin.
export function blankRoom(r) {
  return r.shape === 'rect' && !C.quadMode(r) && !(r.l > 0) && !(r.w > 0);
}
function gridMarkup() {
  return '<defs><pattern id="mw-free-grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="var(--line)" stroke-opacity="0.6" stroke-width="1"/></pattern></defs><rect x="-70" y="-24" width="740" height="408" fill="url(#mw-free-grid)" pointer-events="none"/>';
}
function drawFreeCanvas(r) {
  const data = freeData(),
    points = data.points,
    layout = C.freeLayout(r);
  const ortho = points.every((p, i) => {
    const b = points[(i + 1) % points.length];
    return p.x === b.x || p.y === b.y;
  });
  const numbered = data.closed && !ortho;
  const cx = points.reduce((a, p) => a + p.x, 0) / (points.length || 1),
    cy = points.reduce((a, p) => a + p.y, 0) / (points.length || 1),
    // Contour fermé : extérieur donné par le sens du tracé (coins rentrants d'un L compris).
    turn = points.reduce((a, p, i) => {
      const b = points[(i + 1) % points.length];
      return a + p.x * b.y - b.x * p.y;
    }, 0);
  let html =
    gridMarkup() +
    '<' +
    (data.closed ? 'polygon' : 'polyline') +
    ' points="' +
    points.map((p) => p.x + ',' + p.y).join(' ') +
    '" fill="' +
    (data.closed ? 'var(--sel-soft)' : 'none') +
    '" stroke="var(--brand)" stroke-width="3" stroke-linejoin="round"/>';
  if (numbered)
    for (const key of layout.diagonals) {
      const [a, b] = key.split('-').map(Number);
      html +=
        '<line x1="' +
        points[a].x +
        '" y1="' +
        points[a].y +
        '" x2="' +
        points[b].x +
        '" y2="' +
        points[b].y +
        '" stroke="var(--sub)" stroke-dasharray="5 5"/>';
    }
  points.forEach((p, i) => {
    const b = points[(i + 1) % points.length];
    if (!(data.closed || i < points.length - 1)) return;
    const mx = (p.x + b.x) / 2,
      my = (p.y + b.y) / 2,
      len = Math.hypot(b.x - p.x, b.y - p.y) || 1;
    let nx = -(b.y - p.y) / len,
      ny = (b.x - p.x) / len;
    if (data.closed && turn ? turn > 0 : nx * (mx - cx) + ny * (my - cy) < 0) [nx, ny] = [-nx, -ny];
    const label = String.fromCharCode(65 + i) + (p.length > 0 ? '  ' + fmt(p.length) + ' m' : '');
    const vertical = Math.abs(nx) > 0.7;
    html +=
      '<text class="free-wall" x="' +
      (mx + nx * (vertical ? 12 : 18)) +
      '" y="' +
      (my + ny * 18 + 5) +
      '" text-anchor="' +
      (vertical ? (nx > 0 ? 'start' : 'end') : 'middle') +
      '">' +
      esc(label) +
      '</text>';
  });
  if (data.closed) {
    const pts = points.map((p) => [p.x, p.y]);
    html += wallStateMarkup(r, C.measure(r), pts);
    html += openingHits(
      r,
      pts,
      points.map((p) => p.length),
    );
    html += openingMarks(
      r,
      pts,
      points.map((p) => p.length),
    );
  }
  points.forEach((p, i) => {
    html +=
      '<circle data-free-point="' +
      i +
      '" cx="' +
      p.x +
      '" cy="' +
      p.y +
      '" r="' +
      (numbered ? 10 : 7) +
      '" fill="' +
      (i === freeSelected ? 'var(--brand)' : 'var(--panel)') +
      '" stroke="var(--brand)" stroke-width="2"/>' +
      (numbered
        ? '<text x="' +
          p.x +
          '" y="' +
          (p.y + 4) +
          '" text-anchor="middle" style="pointer-events:none;font-size:11px;fill:var(--ink)">' +
          (i + 1) +
          '</text>'
        : '');
  });
  q('#mw-free-canvas').innerHTML = html;
  return { ortho, numbered, layout };
}
export function renderFreeEditor(r) {
  if (freeRoomId !== r.id) {
    freeSelected = -1;
    freeDrag = null;
    freeRoomId = r.id;
    freeShowShapes = false;
  }
  q('#mw-free-editor').hidden = r.shape !== 'free';
  q('#mw-shapes').hidden = false;
  // Le plan de la pièce EST le dessin : contour libre, ou pièce encore vide (on trace
  // directement dedans). Le plan calculé n'apparaît que pour les autres formes mesurées.
  const board = r.shape === 'free' || blankRoom(r);
  q('#mw-free-board').hidden = !board;
  q('.plan-box .plan').hidden = board;
  q('#mw-draw-shape').hidden = board || r.shape === 'facade';
  if (r.shape !== 'free') {
    if (!board) return;
    q('#mw-free-canvas').innerHTML = gridMarkup();
    ['#mw-free-close', '#mw-free-insert', '#mw-free-remove', '#mw-free-redraw', '#mw-free-other']
      .map(q)
      .forEach((n) => (n.hidden = true));
    freeGridOption.hidden = freeGridHelp.hidden = true;
    q('#mw-free-status').textContent =
      'Tracez la pièce ici d’un seul trait, au doigt ou à la souris : l’appli redresse les murs. Ou saisissez simplement longueur et largeur.';
    return;
  }
  const data = freeData(),
    points = data.points,
    layout = C.freeLayout(r);
  // Contour à angles droits : les longueurs suffisent, les diagonales sont inutiles.
  const ortho = points.every((p, i) => {
    const b = points[(i + 1) % points.length];
    return p.x === b.x || p.y === b.y;
  });
  drawFreeCanvas(r);
  freeGridOption.hidden = data.closed || !points.length;
  freeGridHelp.hidden = data.closed;
  q('#mw-shapes').hidden = data.closed && !freeShowShapes;
  q('#mw-free-other').hidden = !data.closed || freeShowShapes;
  q('#mw-free-close').hidden = data.closed || !points.length;
  q('#mw-free-close').disabled = points.length < 3;
  q('#mw-free-insert').hidden = freeSelected < 0 || points.length < 2 || points.length >= 16;
  q('#mw-free-remove').hidden = freeSelected < 0 || freeSelected >= points.length;
  q('#mw-free-status').textContent = data.closed
    ? 'Saisissez la longueur de chaque mur. Touchez un angle pour le déplacer.'
    : points.length
      ? 'Cliquez pour placer les angles suivants, puis fermez le contour. 16 angles maximum.'
      : 'Tracez la forme de la pièce d’un seul trait, au doigt ou à la souris : l’appli redresse les murs et ferme le contour. Ou cliquez angle par angle.';
  q('#mw-free-redraw').hidden = !points.length;
  q('#mw-free-lengths').innerHTML = data.closed
    ? points
        .map(
          (p, i) =>
            '<label>Mur ' +
            String.fromCharCode(65 + i) +
            (ortho ? '' : ' · ' + (i + 1) + ' → ' + (((i + 1) % points.length) + 1)) +
            ' (m)<input id="mw-free-wall-' +
            i +
            '" data-free-length="' +
            i +
            '" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal" value="' +
            (p.length || '') +
            '"></label>',
        )
        .join('')
    : '';
  q('#mw-free-diagonals').innerHTML = data.closed
    ? layout.diagonals
        .map((key) => {
          const [a, b] = key.split('-').map(Number);
          return (
            '<label>Diagonale ' +
            (a + 1) +
            ' ↔ ' +
            (b + 1) +
            ' (m)<input data-free-diagonal="' +
            key +
            '" type="number" min="0.01" max="100000" step="0.01" inputmode="decimal" value="' +
            (data.diagonals?.[key] || '') +
            '"></label>'
          );
        })
        .join('')
    : '';
  q('#mw-free-diagonal-wrap').hidden = !data.closed || !layout.diagonals.length || ortho;
}
function freeSvgPosition(event) {
  const svg = q('#mw-free-canvas'),
    matrix = svg.getScreenCTM();
  if (!matrix) return null;
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  const snap = q('#mw-free-snap').checked,
    position = (v, max) =>
      snap
        ? Math.max(
            freeGridStep,
            Math.min(max - freeGridStep, Math.round(v / freeGridStep) * freeGridStep),
          )
        : Math.max(15, Math.min(max - 15, v));
  return { x: position(p.x, 600), y: position(p.y, 360) };
}
// Tracé à main levée : on garde le trait brut, puis MetreCore.sketchPolygon le redresse.
let freeStroke = null;
function freeRawPosition(event, inverse = null) {
  const matrix = inverse ? null : q('#mw-free-canvas').getScreenCTM();
  if (!inverse && !matrix) return [0, 0];
  const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse || matrix.inverse());
  return [Math.max(0, Math.min(600, p.x)), Math.max(0, Math.min(360, p.y))];
}
function drawStroke() {
  const svg = q('#mw-free-canvas');
  let path = svg.querySelector('.free-stroke');
  if (!path) {
    path = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    path.setAttribute('class', 'free-stroke');
    svg.appendChild(path);
  }
  path.setAttribute('points', freeStroke.raw.map((p) => p.join(',')).join(' '));
}
function endFreeStroke(event) {
  if (!freeStroke) return false;
  const { raw, first } = freeStroke;
  freeStroke = null;
  const length = raw.reduce(
    (a, p, i) => (i ? a + Math.hypot(p[0] - raw[i - 1][0], p[1] - raw[i - 1][1]) : 0),
    0,
  );
  if (length < 40) {
    // Simple clic : premier angle posé.
    q('#mw-free-canvas .free-stroke')?.remove();
    freeChange((d) => {
      ctx().r.shape = 'free';
      d.points.push({ ...first, length: 0 });
      freeSelected = 0;
    });
    return true;
  }
  // Tablette : un geste interrompu par le système (pointercancel) garde le tracé déjà fait.
  const poly = C.sketchPolygon(raw);
  if (!poly) {
    freeChange((d) => {
      d.points = [];
      freeSelected = -1;
    });
    message(
      'Forme non reconnue : retracez le contour d’un seul trait, en revenant au point de départ.',
      true,
    );
    return true;
  }
  mutate(() => {
    const r = ctx().r;
    r.shape = 'free';
    const data = freeData();
    invalidateFree();
    data.points = poly.map(([x, y]) => ({ x, y, length: 0 }));
    data.closed = true;
    data.diagonals = {};
    r.openings = r.openings.filter((o) => o.wall.charCodeAt(4) - 65 < poly.length);
    freeSelected = -1;
    ensureRoom(r);
  });
  // Au doigt, pas de clavier qui surgit et fait sauter la page : les longueurs sont juste
  // sous le plan, on les touche quand on veut. À la souris, le curseur va dans le premier mur.
  if (event.pointerType === 'mouse') q('#mw-free-lengths input')?.focus();
  message(
    'Contour redressé : ' +
      poly.length +
      ' murs (A à ' +
      String.fromCharCode(64 + poly.length) +
      '). Saisissez leurs longueurs.',
  );
  return true;
}
function endFreeDrag() {
  if (!freeDrag) return;
  const { moved, before } = freeDrag;
  freeDrag = null;
  if (moved)
    mutate(
      () => {
        freeData().diagonals = {};
      },
      render,
      before,
    );
}
export function renderFreePlan(r, m, svg, width) {
  const g = C.geometry({ ...r, h: 1 }),
    draft = r.free?.points || [],
    source = g.error ? draft.map((p) => [p.x, p.y]) : C.drawnOutline(r, g),
    // 0.64.1 : contour redessiné à angles droits, l'écart de mesure réparti sur les murs.
    squared =
      !g.error &&
      source.every((p, i) => {
        const b = source[(i + 1) % source.length];
        return Math.abs(p[0] - b[0]) < 1e-6 || Math.abs(p[1] - b[1]) < 1e-6;
      });
  if (!source.length) {
    svg.innerHTML =
      '<text x="' +
      width / 2 +
      '" y="120" text-anchor="middle">Dessinez le contour à gauche</text>';
    q('#mw-perimeter').textContent = '';
    return;
  }
  const minX = Math.min(...source.map((p) => p[0])),
    minY = Math.min(...source.map((p) => p[1])),
    spanX = Math.max(...source.map((p) => p[0])) - minX || 1,
    spanY = Math.max(...source.map((p) => p[1])) - minY || 1;
  const scale = Math.min((width - 170) / spanX, 140 / spanY),
    ox = (width - spanX * scale) / 2,
    oy = 60;
  const points = source.map((p) => [ox + (p[0] - minX) * scale, oy + (p[1] - minY) * scale]);
  svg.innerHTML =
    '<text x="' +
    width / 2 +
    '" y="20" text-anchor="middle">' +
    (g.freeExact
      ? 'Plan défini par les mesures'
      : squared
        ? 'Dessin à angles droits · écart réparti'
        : g.freeFit
          ? 'Contour ajusté · angles estimés'
          : 'Croquis · non à l’échelle') +
    '</text><' +
    (r.free?.closed ? 'polygon' : 'polyline') +
    ' class="outline" points="' +
    points.map((p) => p.join(',')).join(' ') +
    '"/>';
  // Murs « A · 5,00 m » à l'extérieur du contour ; numéros d'angles seulement s'il reste des
  // diagonales à mesurer (contour qui n'est pas à angles droits).
  // 0.45.0 (audit du PDF) : « extérieur » donné par le sens du contour, pas par le centre :
  // sur un plan en L, les murs du coin rentrant envoyaient leur cote vers l'intérieur, à
  // travers un autre mur.
  const turn = points.reduce((a, p, i) => {
      const b = points[(i + 1) % points.length];
      return a + p[0] * b[1] - b[0] * p[1];
    }, 0),
    outward = turn > 0 ? -1 : 1,
    lengths = draft.map((p) => p.length);
  let html = '';
  points.forEach((p, i) => {
    if (!g.freeExact && !squared && r.free?.closed)
      html +=
        '<text x="' +
        p[0] +
        '" y="' +
        (p[1] - 8) +
        '" class="plan-corner" text-anchor="middle">' +
        (i + 1) +
        '</text>';
    const b = points[(i + 1) % points.length];
    if (!r.free?.closed && i === points.length - 1) return;
    const mx = (p[0] + b[0]) / 2,
      my = (p[1] + b[1]) / 2,
      len = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const nx = (outward * -(b[1] - p[1])) / len,
      ny = (outward * (b[0] - p[0])) / len;
    const vertical = Math.abs(nx) > 0.7;
    html +=
      '<text x="' +
      (mx + nx * (vertical ? 10 : 14)) +
      '" y="' +
      (my + ny * 14 + 4) +
      '" text-anchor="' +
      (vertical ? (nx > 0 ? 'start' : 'end') : 'middle') +
      '">' +
      String.fromCharCode(65 + i) +
      (lengths[i] > 0 ? ' · ' + fmt(lengths[i]) + ' m' : '') +
      '</text>';
  });
  svg.innerHTML += html;
  q('#mw-perimeter').textContent = m.error
    ? 'Complétez le contour et les longueurs.'
    : 'Périmètre mesuré : ' + fmt(m.perimeter) + ' m';
}

// Mise en place au démarrage, une fois Métré déverrouillé (appelée par src/app.js, dans l'ordre).
export function setupFreePlan() {
  freeGridOption.className = 'check';
  freeGridOption.innerHTML =
    '<input id="mw-free-snap" type="checkbox" checked>Aligner les points sur le quadrillage';
  q('#mw-free-canvas').before(freeGridOption);
  freeGridHelp.className = 'field-help';
  freeGridHelp.textContent =
    'Les carreaux ne sont pas des mètres : ce sont vos mesures qui comptent.';
  q('#mw-free-canvas').after(freeGridHelp);
  freeDelete.className = 'delete-dialog';
  freeDelete.id = 'mw-free-delete-dialog';
  freeDelete.innerHTML =
    '<h3>Supprimer cet angle ?</h3><p>Les longueurs des murs adjacents et les diagonales seront à reprendre. Les ouvertures du mur supprimé seront retirées ; celles des autres murs seront conservées.</p><div class="delete-actions"><button id="mw-free-delete-cancel">Annuler</button><button id="mw-free-delete-confirm">Supprimer cet angle</button></div>';
  root.appendChild(freeDelete);
  q('#mw-free-delete-cancel').addEventListener('click', () => freeDelete.close());
  q('#mw-free-delete-confirm').addEventListener('click', () => {
    freeDelete.close();
    mutate(() => {
      const { p, b, f, r } = ctx();
      rememberDeleted({
        kind: 'angle',
        ids: { pid: p.id, bid: b.id, fid: f.id, rid: r.id },
        item: {
          name: 'Angle ' + (freeSelected + 1),
          wallHeights: C.copy(r.wallHeights || {}),
          free: C.copy(r.free),
          surfaces: C.copy(r.surfaces),
          openings: C.copy(r.openings),
          measureConfirmation: r.measureConfirmation,
        },
      });
      freeTopology(freeSelected, true);
    });
  });
  q('#mw-free-close').addEventListener('click', () =>
    freeChange((data) => {
      if (data.points.length < 3) throw Error('Placez au moins trois angles.');
      if (!C.freeSimple(data.points.map((p) => [p.x, p.y])))
        throw Error('Le contour se croise ou est aplati. Déplacez les points.');
      data.closed = true;
    }),
  );
  q('#mw-free-insert').addEventListener('click', () => {
    if (freeSelected >= 0 && freeData().points.length > 1)
      mutate(() => freeTopology(freeSelected + 1, false));
  });
  q('#mw-free-remove').addEventListener('click', () => {
    if (freeSelected >= 0 && freeSelected < freeData().points.length) freeDelete.showModal();
  });
  q('#mw-free-canvas').addEventListener('pointerdown', (event) => {
    if (ctx().r.shape !== 'free') {
      if (!blankRoom(ctx().r)) return;
      ctx().r.free = { points: [], closed: false, diagonals: {} };
    }
    const p = freeSvgPosition(event);
    if (!p) return;
    const data = freeData(),
      hit = event.target.closest('[data-free-point]');
    if (hit) {
      freeSelected = +hit.dataset.freePoint;
      freeDrag = { index: freeSelected, start: p, moved: false, before: snapshot() };
      event.currentTarget.setPointerCapture(event.pointerId);
      renderFreeEditor(ctx().r);
    } else if (!data.closed && !data.points.length) {
      // Premier appui : si le doigt glisse, c'est un tracé ; sinon un angle est posé (mode
      // clic) au relâchement. Rien n'est redessiné pendant le geste : sur tablette, un message
      // qui apparaît au-dessus déplaçait le plan sous le doigt et faussait le tracé.
      const canvas = event.currentTarget;
      if (event.pointerType !== 'mouse') event.preventDefault();
      // Repère figé au début du tracé : un message qui décale la page pendant le geste ne
      // déforme pas le dessin.
      const ctm = canvas.getScreenCTM();
      freeStroke = {
        raw: [freeRawPosition(event)],
        inverse: ctm ? ctm.inverse() : null,
        first: p,
      };
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Événement synthétique sans pointeur actif : pas de capture nécessaire.
      }
    } else if (!data.closed) {
      if (data.points.length >= 16) {
        message('16 angles maximum.', true);
        return;
      }
      freeChange((d) => {
        d.points.push({ ...p, length: 0 });
        freeSelected = d.points.length - 1;
      });
    }
  });
  q('#mw-draw-shape').addEventListener('click', () =>
    requestAnimationFrame(() =>
      q('#mw-free-canvas').scrollIntoView({ block: 'center', behavior: 'smooth' }),
    ),
  );
  q('#mw-free-other').addEventListener('click', () => {
    freeShowShapes = true;
    render();
  });
  q('#mw-free-redraw').addEventListener('click', () =>
    freeChange((d) => {
      d.points = [];
      d.closed = false;
      d.diagonals = {};
      freeSelected = -1;
    }),
  );
  q('#mw-free-canvas').addEventListener('pointermove', (event) => {
    if (freeStroke) return;
    if (!freeDrag) return;
    const p = freeSvgPosition(event);
    if (!p) return;
    if (Math.hypot(p.x - freeDrag.start.x, p.y - freeDrag.start.y) < 2 && !freeDrag.moved) return;
    freeDrag.moved = true;
    Object.assign(freeData().points[freeDrag.index], p);
    invalidateFree();
    renderFreeEditor(ctx().r);
  });
  // Le tracé suit le doigt même s'il sort du plan ou si le plan bouge : écoute sur la fenêtre.
  window.addEventListener('pointermove', (event) => {
    if (!freeStroke) return;
    freeStroke.raw.push(freeRawPosition(event, freeStroke.inverse));
    drawStroke();
  });
  window.addEventListener('pointerup', (e) => {
    if (freeStroke) endFreeStroke(e);
  });
  window.addEventListener('pointercancel', (e) => {
    if (freeStroke) endFreeStroke(e);
  });
  q('#mw-free-canvas').addEventListener('pointerup', (e) => endFreeStroke(e) || endFreeDrag());
  q('#mw-free-canvas').addEventListener('pointercancel', (e) => endFreeStroke(e) || endFreeDrag());
  q('#mw-free-editor').addEventListener('input', (event) =>
    mutate(
      () => {
        const el = event.target,
          data = freeData();
        if (el.dataset.freeLength !== undefined)
          data.points[+el.dataset.freeLength].length = C.draftNumber(el.value);
        else if (el.dataset.freeDiagonal)
          data.diagonals[el.dataset.freeDiagonal] = C.draftNumber(el.value);
        else return;
        invalidateFree();
        ensureRoom(ctx().r);
        toScale(ctx().r);
      },
      (...args) => {
        refreshMeasurements(...args);
        drawFreeCanvas(ctx().r);
      },
    ),
  );
}
