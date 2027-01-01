/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Plans calculés (L, façade, détail des calculs) et murs colorés.

import { C, esc, fmt, q } from './base.js';
import { isDde } from './navigation.js';
import { openingMarks, renderFreePlan } from './free-plan.js';
import { renderCeiling, renderWallHeights } from './heights.js';
import { renderRoof } from './roof.js';
import { humidityMarkup } from './diagnostics.js';
import { pickedWall } from './visit.js';
import { surfaceCurrent } from './supports.js';
import { openingHits } from './opening-move.js';
import { pcHitsWalls } from './plan-cote.js';

function renderLPlan(r, m, svg, width) {
  const quad = C.quadMode(r),
    actual = C.geometry({ ...r, h: 1 }),
    illustration = !!actual.error;
  const g = illustration
    ? C.geometry(
        quad
          ? { shape: 'rect', quadByWalls: true, quadWalls: [5, 4, 5, 4], h: 1 }
          : { shape: 'l', lWalls: [5, 2, 3, 2, 2, 4], h: 1, lOrientation: r.lOrientation || 0 },
      )
    : actual;
  const [a, b, c, d, e, f] = g.lengths,
    orientation = quad ? 0 : r.lOrientation || 0;
  // Trace every measured wall without silently adjusting a length to close the L.
  const path = (
    quad
      ? [
          [0, 0],
          [a, 0],
          [a, b],
          [a - c, b],
          [a - c, b - d],
        ]
      : [
          [0, 0],
          [a, 0],
          [a, b],
          [a - c, b],
          [a - c, b + d],
          [a - c - e, b + d],
          [a - c - e, b + d - f],
        ]
  ).map(([x, y]) => [orientation & 1 ? -x : x, orientation & 2 ? -y : y]);
  const minX = Math.min(...path.map((p) => p[0])),
    minY = Math.min(...path.map((p) => p[1]));
  const spanX = Math.max(...path.map((p) => p[0])) - minX,
    spanY = Math.max(...path.map((p) => p[1])) - minY;
  const scale = Math.min((width - 100) / spanX, 140 / spanY),
    ox = (width - spanX * scale) / 2 - minX * scale,
    oy = 58 - minY * scale;
  const points = path.map(([x, y]) => [ox + x * scale, oy + y * scale]);
  svg.dataset.illustration = String(illustration);
  svg.dataset.scale = String(scale);
  svg.setAttribute(
    'aria-label',
    quad ? 'Quatre murs repérés de A à D.' : 'Plan en L : six murs repérés de A à F.',
  );
  const uncertain = !illustration && !!actual.warning;
  svg.innerHTML =
    '<text x="' +
    width / 2 +
    '" y="18" text-anchor="middle">' +
    (illustration
      ? 'Schéma de repérage · non à l’échelle'
      : uncertain
        ? 'Longueurs à l’échelle · angles supposés droits'
        : 'Plan selon vos mesures') +
    '</text><' +
    (uncertain ? 'polyline' : 'polygon') +
    ' class="outline"' +
    (uncertain ? ' style="fill:none"' : '') +
    ' points="' +
    points.map((p) => p.join(',')).join(' ') +
    '"/>';
  if (uncertain)
    svg.innerHTML +=
      '<line data-closure-gap="true" x1="' +
      points.at(-1)[0] +
      '" y1="' +
      points.at(-1)[1] +
      '" x2="' +
      points[0][0] +
      '" y2="' +
      points[0][1] +
      '" stroke="var(--danger)" stroke-width="2" stroke-dasharray="5 4"/><text x="' +
      width / 2 +
      '" y="239" text-anchor="middle">Pointillés : écart de fermeture, pas un mur</text>';
  const sign = orientation === 1 || orientation === 2 ? -1 : 1;
  path.slice(0, -1).forEach(([x, y], i) => {
    const b = path[i + 1],
      dx = b[0] - x,
      dy = b[1] - y,
      len = Math.hypot(dx, dy),
      tx = ox + ((x + b[0]) * scale) / 2 + ((sign * dy) / len) * 17,
      ty = oy + ((y + b[1]) * scale) / 2 - ((sign * dx) / len) * 17;
    svg.innerHTML +=
      '<text data-plan-wall="' +
      i +
      '" x="' +
      tx +
      '" y="' +
      ty +
      '" dominant-baseline="middle" text-anchor="middle" style="font-weight:700">' +
      String.fromCharCode(65 + i) +
      '</text>';
  });
  q('#mw-l-walls summary').textContent = quad
    ? 'Longueurs des murs A à D'
    : 'Longueurs des murs A à F';
  q('#mw-l-wall-lengths').textContent = (quad ? r.quadWalls : C.lWallValues(r))
    .map((v, i) => String.fromCharCode(65 + i) + ' : ' + (v > 0 ? fmt(v) + ' m' : 'à saisir'))
    .join(' · ');
  q('#mw-perimeter').textContent = m.error
    ? 'Surfaces en attente de six mesures cohérentes et de la hauteur.'
    : 'Périmètre : ' + fmt(m.perimeter) + ' m';
}
function renderCalculationDetails(r, m) {
  const host = q('#mw-calculation-content');
  const opened = new Set(
    [...host.querySelectorAll('.calculation-wall')].flatMap((node, index) =>
      node.open ? [index] : [],
    ),
  );
  if (m.error) {
    host.innerHTML =
      '<p class="muted">' +
      esc(m.error) +
      ' Les calculs seront détaillés une fois les mesures complétées.</p>';
    return;
  }
  const number = (n) =>
    Number.isFinite(n) ? n.toLocaleString('fr-FR', { maximumFractionDigits: 6 }) : fmt(n);
  const square = (n) => (n === null ? 'À confirmer' : number(n) + ' m²');
  const line = (text) => '<p>' + esc(text) + '</p>';
  let formula, substitution;
  if (r.shape === 'free') {
    formula = 'Somme des aires des triangles du contour';
    substitution = m.triangles
      .map((t) => {
        const p = t.map((i) => m.points[i]);
        return number(C.freeArea(p));
      })
      .join(' + ');
  } else if (C.quadMode(r)) {
    const [a, b, c, d] = r.quadWalls;
    formula = 'Moyenne de A et C × moyenne de B et D';
    substitution =
      '((' +
      number(a) +
      ' + ' +
      number(c) +
      ') ÷ 2) × ((' +
      number(b) +
      ' + ' +
      number(d) +
      ') ÷ 2)';
  } else if (r.shape === 'l') {
    if (r.lWalls) {
      const [, b, c, , e, f] = r.lWalls;
      formula = 'E × F + C × B (addition de deux rectangles)';
      substitution = number(e) + ' × ' + number(f) + ' + ' + number(c) + ' × ' + number(b);
    } else {
      formula = 'Longueur × largeur − largeur du retrait × profondeur du retrait';
      substitution =
        number(r.l) + ' × ' + number(r.w) + ' − ' + number(r.cx) + ' × ' + number(r.cy);
    }
  } else if (r.shape === 'circle') {
    formula = 'π × (diamètre ÷ 2)²';
    substitution = 'π × (' + number(r.l) + ' ÷ 2)²';
  } else {
    formula = r.shape === 'square' ? 'Côté × côté' : 'Longueur × largeur';
    substitution = number(r.l) + ' × ' + number(r.shape === 'square' ? r.l : r.w);
  }
  let html = '<h4>Sol et plafond — calculés séparément</h4>' + line('Formule : ' + formula);
  if (m.area === null)
    html += line(
      'À confirmer : le contour présente un écart. Complétez les mesures ou validez une estimation lorsque celle-ci est disponible.',
    );
  else
    html +=
      line('Sol : ' + substitution + ' = ' + square(m.area)) +
      (m.ceilingArea === null
        ? line(
            'Plafond à confirmer : les hauteurs des murs ne définissent pas sa surface inclinée.',
          )
        : line('Plafond : ' + substitution + ' = ' + square(m.ceilingArea))) +
      (m.estimated
        ? line(
            r.shape === 'free'
              ? 'Estimation validée : les angles sont guidés par le croquis ; les longueurs mesurées sont respectées.'
              : 'Estimation validée : cette formule suppose des angles droits et ne détermine pas les angles réels.',
          )
        : '');
  if (r.ceiling?.enabled && r.shape !== 'facade') {
    html =
      '<h4>Sol</h4>' +
      line('Formule : ' + formula) +
      line('Sol : ' + substitution + ' = ' + square(m.area)) +
      '<h4>Plafond et rampants — pans mesurés</h4>';
    for (const p of C.ceilingPanels(r))
      html += line(
        C.panelLabel(r, p.key) +
          ' : ' +
          number(p.length) +
          ' × ' +
          number(p.width) +
          ' = ' +
          square(C.panelArea(p)),
      );
    for (const x of C.roofWindows(r))
      html += line(
        'Fenêtre de toit, ' +
          C.panelLabel(r, x.pan) +
          ' : ' +
          (C.windowReady(x)
            ? number(x.width) +
              ' × ' +
              number(x.height) +
              ' × ' +
              x.qty +
              ' = ' +
              square(C.windowArea(x)) +
              (r.deduct ? ' (déduits).' : ' (non déduits).')
            : 'à mesurer, rien de déduit.'),
      );
    html += line(
      'Total : somme des pans' +
        (r.deduct && C.roofWindows(r).some(C.windowReady) ? ' − fenêtres de toit' : '') +
        ', sans ajouter la surface du sol = ' +
        square(m.ceilingArea),
    );
  }
  if (r.shape === 'facade')
    html = line('Mur isolé : aucun sol ni plafond dans ce relevé de surface.');
  html +=
    '<h4>Murs</h4>' +
    line(
      'Surface brute = longueur du mur × hauteur. Surface nette = surface brute − ouvertures déduites.',
    );
  if (r.shape === 'circle')
    html += line(
      'Longueur de la paroi courbe : π × ' + number(r.l) + ' = ' + number(m.lengths[0]) + ' m.',
    );
  html += line(
    (r.shape === 'facade' ? 'Longueur du mur : ' : 'Périmètre : ') +
      m.lengths.map(number).join(' + ') +
      ' = ' +
      number(m.perimeter) +
      ' m.',
  );
  for (const wall of m.rows.filter((row) => row.wall)) {
    html +=
      '<details class="calculation-wall"><summary>' +
      esc(wall.label) +
      ' · ' +
      esc(square(wall.net)) +
      (r.vpp && wall.net !== wall.clear ? ' en vide pour plein' : ' nets') +
      '</summary>';
    html += line(
      wall.profile.points
        ? 'Brut (pignon, somme des largeurs × hauteur moyenne) : ' +
            wall.profile.points
              .slice(1)
              .map(
                ([x, h], i) =>
                  number(x - wall.profile.points[i][0]) +
                  ' × (' +
                  number(wall.profile.points[i][1]) +
                  ' + ' +
                  number(h) +
                  ') ÷ 2',
              )
              .join(' + ') +
            ' = ' +
            square(wall.gross)
        : wall.profile.sloped
          ? 'Brut : ' +
            number(wall.length) +
            ' × (' +
            number(wall.profile.start) +
            ' + ' +
            number(wall.profile.end) +
            ') ÷ 2 = ' +
            square(wall.gross)
          : 'Brut : ' +
            number(wall.length) +
            ' × ' +
            number(wall.profile.start) +
            ' = ' +
            square(wall.gross),
    );
    const openings = r.openings.filter((o) => o.wall === wall.key);
    if (!r.deduct) html += line('Déduction des ouvertures désactivée : aucune surface retirée.');
    else if (r.vpp)
      html += line(
        'BPU IMH : ouvertures comptées dans les zones à décontaminer (vide pour plein), déduites des zones à déposer. Mur sans ses ouvertures : ' +
          square(wall.clear),
      );
    for (const o of openings)
      html += line(
        o.type +
          ' : ' +
          number(o.width) +
          ' × ' +
          number(o.height) +
          ' × ' +
          o.qty +
          ' = ' +
          square(C.openingArea(o)) +
          ' ; bas à ' +
          number(o.bottom) +
          ' m du sol' +
          (!r.deduct ? ' (non déduite).' : '.'),
      );
    if (!openings.length) html += line('Aucune ouverture sur ce mur.');
    html += line(
      'Net : ' + number(wall.gross) + ' − ' + number(wall.deduction) + ' = ' + square(wall.net),
    );
    if (wall.zones.length > 1)
      for (const [index, z] of wall.zones.entries()) {
        html +=
          '<h5>Zone ' + (index + 1) + ' · ' + esc(z.finish || 'Revêtement non renseigné') + '</h5>';
        html += line(
          'Du sol : ' +
            number(z.bottom) +
            ' à ' +
            number(z.bottom + z.height) +
            ' m. Hauteur : ' +
            number(z.height) +
            ' m' +
            (index === wall.zones.length - 1 ? ' (hauteur restante du mur).' : '.'),
        );
        html += line(
          wall.profile.sloped || wall.profile.points
            ? 'Brut de la zone : aire du profil comprise entre ' +
                number(z.bottom) +
                ' et ' +
                number(z.bottom + z.height) +
                ' m = ' +
                square(z.gross)
            : 'Brut de la zone : ' +
                number(wall.length) +
                ' × ' +
                number(z.height) +
                ' = ' +
                square(z.gross),
        );
        if (r.deduct && (!r.vpp || z.deduction > 0))
          for (const o of openings) {
            const intersection = Math.max(
              0,
              Math.min(z.bottom + z.height, o.bottom + o.height) - Math.max(z.bottom, o.bottom),
            );
            html += line(
              o.type +
                ' — hauteur commune : max(0 ; min(' +
                number(z.bottom + z.height) +
                ' ; ' +
                number(o.bottom + o.height) +
                ') − max(' +
                number(z.bottom) +
                ' ; ' +
                number(o.bottom) +
                ')) = ' +
                number(intersection) +
                ' m. Déduction : ' +
                number(o.width) +
                ' × ' +
                number(intersection) +
                ' × ' +
                o.qty +
                ' = ' +
                square(o.width * intersection * o.qty),
            );
          }
        html += line(
          'Net de la zone : ' +
            number(z.gross) +
            ' − ' +
            number(z.deduction) +
            ' = ' +
            square(z.net) +
            (z.treat ? ' · zone à traiter.' : ' · zone non retenue pour les travaux.'),
        );
      }
    html +=
      line('Surface du mur à traiter : somme des zones cochées = ' + square(wall.treated)) +
      (!wall.zones.every((z) => z.valid)
        ? line('Répartition ou déduction incohérente : résultat à corriger.')
        : '') +
      '</details>';
  }
  html += line(
    'Murs nets : ' +
      m.rows
        .filter((row) => row.wall)
        .map((row) => number(row.clear))
        .join(' + ') +
      ' = ' +
      square(m.wallNet),
  );
  html +=
    '<p class="muted">Dimensions en mètres, surfaces en m². Valeurs détaillées arrondies à six décimales au maximum ; les calculs conservent leur précision interne. Les ouvertures sont réparties entre les zones selon leur hauteur commune.</p>';
  host.innerHTML = html;
  host
    .querySelectorAll('.calculation-wall')
    .forEach((node, index) => (node.open = opened.has(index)));
}
function renderFacadePlan(r, m, svg, width) {
  const valid = !m.error,
    p = C.wallProfile(r, 'wallA'),
    l = valid ? r.l : 5,
    h1 = valid ? p.start : 3,
    h2 = valid ? p.end : 3,
    h = Math.max(h1, h2),
    scale = Math.min((width - 110) / l, 130 / h),
    x = (width - l * scale) / 2,
    // 0.73.5 : façade étroite, H1 et H2 se lisent de chaque côté (l'une sur l'autre au-dessus).
    beside = l * scale < 170 && x >= 85,
    y = 185;
  svg.setAttribute('aria-label', 'Façade vue de face, H1 à gauche et H2 à droite');
  svg.innerHTML =
    '<text x="' +
    width / 2 +
    '" y="20" text-anchor="middle">' +
    (valid ? 'Vue de face · mur A' : 'Schéma de façade · mesures à compléter') +
    '</text><polygon class="outline" points="' +
    [
      [x, y],
      [x, y - h1 * scale],
      [x + l * scale, y - h2 * scale],
      [x + l * scale, y],
    ]
      .map((p) => p.join(','))
      .join(' ') +
    '"/><text x="' +
    width / 2 +
    '" y="215" text-anchor="middle">Longueur : ' +
    (r.l > 0 ? fmt(r.l) + ' m' : 'à saisir') +
    '</text><text x="' +
    (beside ? x - 10 : x) +
    '" y="' +
    (y - h1 * scale + (beside ? 10 : -12)) +
    (beside ? '" text-anchor="end' : '') +
    '">H1 · ' +
    (valid ? fmt(h1) + ' m' : 'à saisir') +
    '</text><text x="' +
    (x + l * scale + (beside ? 10 : 0)) +
    '" y="' +
    (y - h2 * scale + (beside ? 10 : -12)) +
    '" text-anchor="' +
    (beside ? 'start' : 'end') +
    '">H2 · ' +
    (valid ? fmt(h2) + ' m' : 'à saisir') +
    '</text>';
  q('#mw-perimeter').textContent = valid
    ? 'Surface brute : ' +
      fmt(m.wallGross) +
      ' m² · ouvertures déduites : ' +
      fmt(m.wallGross - m.wallNet) +
      ' m²'
    : '';
}
// 0.20.0 (AvG) : le plan montre l'état de chaque mur (bleu nettoyer, orange déposer, gris
// rien, pointillé = revêtement à préciser), comme dans le rapport de visite. Chaque mur se
// touche pour ouvrir sa fiche (action, revêtement, + porte, + fenêtre).
export function wallStateMarkup(r, m, pts) {
  const rows = Object.fromEntries((m.rows || []).map((x) => [x.key, x])),
    seg = (cls, a, b, extra = '') =>
      '<line class="' +
      cls +
      '"' +
      extra +
      ' x1="' +
      a[0] +
      '" y1="' +
      a[1] +
      '" x2="' +
      b[0] +
      '" y2="' +
      b[1] +
      '"';
  return pts
    .map((a, i) => {
      const b = pts[(i + 1) % pts.length],
        key = C.wallKey(i),
        row = rows[key];
      let html = '';
      if (row) {
        const state = surfaceCurrent(row),
          todo = state !== 'rien' && row.zones.some((z) => z.treat && !z.finish);
        html += seg('plan-state is-' + state + (todo ? ' is-todo' : ''), a, b) + '/>';
      }
      return (
        html +
        seg(
          'plan-pick' + (key === pickedWall ? ' is-picked' : ''),
          a,
          b,
          ' data-plan-pick="' + key + '"',
        ) +
        '><title>Mur ' +
        key.slice(4) +
        '</title></line>'
      );
    })
    .join('');
}
export function renderPlan(r, m) {
  if (!r) return;
  // Cage d'escalier : pas de plan calculé, le schéma est dans l'éditeur de la cage.
  if (r.shape === 'stair') {
    q('#mw-plan').innerHTML = '';
    return;
  }
  renderPlanShape(r, m);
  if (isDde()) q('#mw-plan').insertAdjacentHTML('beforeend', humidityMarkup(r, q('#mw-plan')));
}
function renderPlanShape(r, m) {
  renderPlanBody(r, m);
  // Ouvertures sur le plan calculé (rectangle, L, murs saisis) ; le contour libre les dessine
  // sur son propre canevas.
  const svg = q('#mw-plan'),
    g = C.geometry({ ...r, h: 1 }),
    outline = svg.querySelector('polygon.outline');
  if (r.shape === 'free' || r.shape === 'facade' || g.error || !outline?.points) return;
  if (svg.dataset.illustration === 'true') return;
  const pts = Array.from(outline.points, (p) => [p.x, p.y]);
  if (pts.length !== g.lengths.length) return;
  // Murs cliquables, colorés selon leur traitement (0.20.0).
  svg.insertAdjacentHTML('beforeend', wallStateMarkup(r, m, pts));
  // 0.56.0 : portes et fenêtres à glisser le long des murs (opening-move.js).
  svg.insertAdjacentHTML('beforeend', openingHits(r, pts, g.lengths));
  svg.insertAdjacentHTML('beforeend', openingMarks(r, pts, g.lengths));
}
function renderPlanBody(r, m) {
  renderWallHeights(r);
  renderCeiling(r);
  renderRoof(r);
  renderCalculationDetails(r, m);
  q('#mw-pane-geometry .section-head h3').textContent =
    r.shape === 'facade' ? 'Façade ou mur isolé' : 'Forme et mesures';
  q('#mw-pane-geometry .section-head p').textContent =
    r.shape === 'facade'
      ? 'Renseignez la longueur et la hauteur. Pour un haut en pente, ouvrez les hauteurs particulières.'
      : 'Saisissez les mesures en mètres. Les autres formes sont disponibles dans les mesures avancées.';
  q('#mw-stat-floor').parentElement.hidden = r.shape === 'facade';
  q('#mw-stat-ceiling').parentElement.hidden = r.shape === 'facade';
  q('.plan-heading span:last-child').textContent =
    r.shape === 'facade' ? 'Vue de face' : 'Vue de dessus';
  const svg = q('#mw-plan');
  q('#mw-l-walls').hidden = r.shape !== 'l' && !C.quadMode(r);
  const width = Math.max(240, Math.round(svg.parentElement.clientWidth || 390)),
    height = 245;
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  if (r.shape === 'free') {
    renderFreePlan(r, m, svg, width);
    return;
  }
  if (r.shape === 'facade') {
    renderFacadePlan(r, m, svg, width);
    return;
  }
  if (r.shape === 'l' || C.quadMode(r)) {
    renderLPlan(r, m, svg, width);
    return;
  }
  svg.removeAttribute('data-illustration');
  svg.setAttribute('aria-label', 'Plan coté de la pièce');
  if (m.error) {
    svg.innerHTML =
      '<text x="' + width / 2 + '" y="122" text-anchor="middle">Plan en attente de mesures</text>';
    q('#mw-perimeter').textContent = '';
    return;
  }
  let markup = '';
  if (r.shape === 'circle')
    markup =
      '<circle class="outline" cx="' +
      width / 2 +
      '" cy="118" r="70"/><text x="' +
      width / 2 +
      '" y="115" text-anchor="middle">Ø ' +
      fmt(r.l) +
      ' m</text><text x="' +
      width / 2 +
      '" y="140" text-anchor="middle">' +
      fmt(m.area) +
      ' m²</text><text x="' +
      width / 2 +
      '" y="220" text-anchor="middle">A · paroi courbe</text>';
  else {
    const scale = Math.min((width - 115) / m.l, 140 / m.w),
      ox = (width - m.l * scale) / 2,
      oy = (height - m.w * scale) / 2;
    const points = m.points.map(([x, y]) => [ox + x * scale, oy + y * scale]);
    markup = '<polygon class="outline" points="' + points.map((p) => p.join(',')).join(' ') + '"/>';
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        len = Math.hypot(dx, dy);
      const vertical = Math.abs(dy) > Math.abs(dx),
        // 0.32.0 (AvG, ergonomie lot 3) : murs verticaux écrits à l'horizontale, sur deux
        // lignes (lettre puis longueur), au lieu d'un texte tourné peu lisible sur tablette.
        gap = vertical ? 30 : 23;
      let x = (a[0] + b[0]) / 2 + (dy / len) * gap,
        y = (a[1] + b[1]) / 2 - (dx / len) * gap;
      const letter = String.fromCharCode(65 + i),
        size = fmt(m.lengths[i]) + ' m';
      markup += vertical
        ? '<text x="' +
          x +
          '" y="' +
          y +
          '" text-anchor="middle"><tspan x="' +
          x +
          '" dy="-0.25em">' +
          letter +
          '</tspan><tspan x="' +
          x +
          '" dy="1.2em">' +
          size +
          '</tspan></text>'
        : '<text x="' +
          x +
          '" y="' +
          y +
          '" dominant-baseline="middle" text-anchor="middle">' +
          letter +
          ' · ' +
          size +
          '</text>';
    });
    // 0.73.5 : dans une pièce étroite (couloir), la surface passait sur les murs et sur leurs
    // longueurs. Elle se lit alors au-dessus du plan.
    const surface = fmt(m.area) + ' m²',
      narrow = m.l * scale < surface.length * 9.5 + 10 || m.w * scale < 26;
    markup +=
      '<text x="' +
      width / 2 +
      '" y="' +
      (narrow ? 11 : height / 2) +
      '" dominant-baseline="central" text-anchor="middle"' +
      (narrow ? '' : ' style="font-size:17px;font-weight:500"') +
      '>' +
      (narrow ? 'Sol : ' : '') +
      surface +
      '</text>';
  }
  svg.innerHTML = markup;
  q('#mw-perimeter').textContent = 'Périmètre : ' + fmt(m.perimeter) + ' m';
}

// ── 0.34.0 (AvG, retours tablette 12/12) : cotes des petits murs qui se chevauchent ─────
// À l'écran, une étiquette « B · 1,00 m » qui touche sa voisine ne garde que sa lettre et
// s'écarte du centre jusqu'à ne plus rien toucher ; ses longueurs sont listées sous le plan.
// Mesure réelle du texte (getBBox) : rien ne bouge si le plan n'est pas affiché.
function wallLabelParts(t) {
  const spans = t.querySelectorAll('tspan');
  if (spans.length === 2 && /^[A-Z]$/.test(spans[0].textContent.trim()))
    return [spans[0].textContent.trim(), spans[1].textContent.trim()];
  const m = /^([A-Z])(?:\s*·?\s+(.+?))?$/.exec(t.textContent.trim());
  return m ? [m[1], m[2] || ''] : null;
}
// 0.73.5 : la lettre d'un petit mur se pose près de SON mur, à la première place libre : dehors,
// dedans, puis plus loin. Avant, elle s'éloignait du centre et pouvait finir loin de son mur.
export function placeWallLetters(svg, letters, taken) {
  const shape = svg.querySelector('.outline, polygon'),
    pts = shape?.points ? Array.from(shape.points, (p) => [p.x, p.y]) : [];
  if (pts.length < 3) return;
  const area = pts.reduce((a, p, i) => {
      const b = pts[(i + 1) % pts.length];
      return a + p[0] * b[1] - b[0] * p[1];
    }, 0),
    out = area > 0 ? -1 : 1,
    busy = taken.filter(Boolean);
  // Part d'une boîte prise par un autre texte ou par un mur (0 = place libre).
  const cost = (b) =>
    busy.filter((o) => b[0] < o[2] && o[0] < b[2] && b[1] < o[3] && o[1] < b[3]).length * 3 +
    (pcHitsWalls(b, pts) ? 1 : 0);
  for (const t of letters) {
    const i = t.textContent.trim().charCodeAt(0) - 65,
      a = pts[i],
      b = pts[(i + 1) % pts.length];
    if (!a || !b) continue;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
      nx = (out * -(b[1] - a[1])) / len,
      ny = (out * (b[0] - a[0])) / len;
    let best = null;
    for (const away of [11, -11, 15, -15, 21, 28, 36])
      for (const along of [0.5, 0.35, 0.65, 0.2, 0.8]) {
        const x = a[0] + (b[0] - a[0]) * along + nx * away,
          y = a[1] + (b[1] - a[1]) * along + ny * away,
          place = [x - 5.5, y - 7, x + 5.5, y + 7],
          c = cost(place);
        if (!best || c < best.c) best = { x, y, place, c };
      }
    busy.push(best.place);
    t.setAttribute('x', best.x);
    t.setAttribute('y', best.y);
    t.setAttribute('text-anchor', 'middle');
    t.setAttribute('dominant-baseline', 'central');
    t.removeAttribute('transform');
  }
}
export function declutterWallLabels(svg) {
  const labels = [...svg.querySelectorAll('text')]
    .map((t) => ({ t, parts: wallLabelParts(t) }))
    .filter((x) => x.parts);
  if (labels.length < 2) return [];
  const box = (x) => {
    try {
      const b = x.t.getBBox();
      return b.width ? [b.x - 2, b.y - 1, b.x + b.width + 2, b.y + b.height + 1] : null;
    } catch {
      return null;
    }
  };
  const clash = () => {
    const out = new Set(),
      boxes = labels.map(box);
    if (boxes.some((b) => !b)) return [];
    for (let i = 0; i < labels.length; i++)
      for (let j = i + 1; j < labels.length; j++) {
        const a = boxes[i],
          b = boxes[j];
        if (a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3])
          out.add(labels[i]).add(labels[j]);
      }
    return [...out];
  };
  const crowded = clash();
  if (!crowded.length) return [];
  const short = new Set(crowded);
  for (const x of crowded) {
    const y = x.t.querySelector('tspan')?.getAttribute('dy') ? +x.t.getAttribute('y') : null;
    x.t.textContent = x.parts[0];
    if (y !== null) x.t.setAttribute('dominant-baseline', 'middle');
  }
  placeWallLetters(
    svg,
    crowded.map((x) => x.t),
    labels.filter((x) => !short.has(x)).map(box),
  );
  return labels.filter((x) => short.has(x) && x.parts[1]).map((x) => x.parts);
}
