/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Plan d'ensemble : dessin du plan, à l'écran et dans le rapport PDF (0.49.0).

import { C, esc, fmt } from './base.js';
import { placeLabel } from './visit.js';
import {
  SP_DOOR,
  SP_EXT,
  SP_MARK,
  SP_PRINT_SMOKE,
  SP_WALL_DRAW,
  spBounds,
  spDone,
  spExterior,
  spGrid,
  spInside,
  spLabel,
  spNum,
  spOpeningGeo,
  spOpenings,
  spOverlaps,
  spSmoke,
  spVoids,
} from './site-plan-geometry.js';
import { sdDrawn } from './shared-doors.js';
import { ppItems } from './plan-pose.js';
import { rpDate } from './report.js';

// Dessin du plan (contenu SVG, en mètres), en couches : murs, pièces, portes et fenêtres,
// noms et surfaces, repères. Chaque élément d'une pièce porte data-sp-of pour suivre le glisser.
// print : couleurs fixes pour le PDF.
// 0.62.0 (AvG 21/12) : étages alignés grâce à l'escalier. La cage d'escalier, rangée sur un
// étage, apparaît verrouillée au même endroit sur les autres étages qu'elle dessert (repère
// commun). Rien d'obligatoire :
// sans escalier relié par le nom de ses niveaux, chaque étage reste un plan à part.
export function spAlign(b, f) {
  const ghosts = [];
  for (const s of C.stairLinks(b))
    if (s.floors.includes(f)) {
      const it = C.planLayout(s.home).find((x) => x.r === s.r);
      if (it) ghosts.push({ ...it, home: s.home });
    }
  return { ghosts };
}
function spAlignSvg(fs, opts) {
  const al = opts.align;
  if (!al) return '';
  const pts = (P) => P.map(([x, y]) => spNum(x) + ',' + spNum(y)).join(' ');
  const violet = '#6a3fc9',
    ghosts = al.ghosts
      .map(
        (g, k) =>
          '<g class="sp-ghost" data-sp-ghost="' +
          k +
          '"><pattern id="sp-stair' +
          (opts.print ? 'p' : '') +
          k +
          '" width="0.3" height="0.3" patternUnits="userSpaceOnUse"><rect width="0.3" height="0.3" fill="#efe9fb"/><line x1="0" y1="0" x2="0.3" y2="0" stroke="' +
          violet +
          '" stroke-width="0.04"/></pattern><polygon points="' +
          pts(g.points) +
          '" fill="url(#sp-stair' +
          (opts.print ? 'p' : '') +
          k +
          ')" stroke="' +
          violet +
          '" stroke-width="2.5" stroke-dasharray="8 4" vector-effect="non-scaling-stroke"/><text class="sp-ghost-text" x="' +
          spNum(g.x + g.w / 2) +
          '" y="' +
          spNum(g.y + g.h / 2 + fs * 0.3) +
          '" font-size="' +
          spNum(fs * 0.85) +
          '" font-weight="800" text-anchor="middle" stroke="#efe9fb" stroke-width="' +
          spNum(fs * 0.4) +
          '" stroke-linejoin="round" paint-order="stroke" fill="' +
          violet +
          '">🔒 ' +
          esc(g.r.name && !/^cage d.escalier$/i.test(g.r.name) ? g.r.name : 'Escalier') +
          '</text></g>',
      )
      .join('');
  return ghosts;
}
const spMarkRadius = (fs) => Math.max(0.28, fs * 1.05);
// 0.73.1 : le nom se décale au-dessus ou au-dessous d'un repère (départ du feu ou des eaux) qui le
// cacherait, s'il reste dans la pièce ; sinon il ne bouge pas.
export function spLabelTop(pts, x, top, half, tall, marks, it, rad) {
  const own = marks.map((m) => [m.x - it.x, m.y - it.y]),
    gap = 0.05,
    free = (t) =>
      own.every(
        ([mx, my]) =>
          mx + rad < x - half || mx - rad > x + half || my + rad <= t || my - rad >= t + tall,
      ),
    inside = (t) =>
      [x - half, x, x + half].every((px) =>
        [t - 0.08, t + tall / 2, t + tall + 0.08].every((py) => spInside([px, py], pts)),
      );
  if (free(top)) return top;
  const spots = own
    .flatMap(([, my]) => [my + rad + gap, my - rad - gap - tall])
    .filter((t) => free(t) && inside(t))
    .sort((a, b) => Math.abs(a - top) - Math.abs(b - top));
  return spots.length ? spots[0] : top;
}
// 0.73.2 : dans une petite pièce, le nom n'a pas la place de se décaler : le repère rapetisse, puis
// le texte aussi, puis les m² s'effacent (ils sont dans la fiche). bare = hauteur du nom seul.
const SP_SMALL = 0.65;
export function spLabelFit(pts, lb, half, tall, bare, marks, it, rad) {
  const over = (top, h, t, r) =>
    marks.flatMap((m, i) => {
      const mx = m.x - it.x,
        my = m.y - it.y;
      return mx + r < lb.x - h || mx - r > lb.x + h || my + r <= top || my - r >= top + t
        ? []
        : [i];
    });
  const near = over(lb.y - tall / 2, half, tall, rad);
  for (const [mark, text, sub] of [
    [1, 1, true],
    [SP_SMALL, 1, true],
    [SP_SMALL, 0.85, true],
    [SP_SMALL, 0.75, true],
    [SP_SMALL, 0.85, false],
    [SP_SMALL, 0.75, false],
  ]) {
    const h = half * text,
      t = (sub ? tall : bare) * text,
      top = spLabelTop(pts, lb.x, lb.y - t / 2, h, t, marks, it, rad * mark);
    if (!over(top, h, t, rad * mark).length) return { top, mark, text, sub, near };
  }
  return { top: lb.y - tall / 2, mark: SP_SMALL, text: 1, sub: true, near };
}
export function sitePlanContent(f, opts = {}) {
  const items = opts.print ? C.planLayout(f) : ppItems(f),
    marks = f.marks || [],
    span = opts.span || Math.max(4, ...[spBounds(items, marks)].map((b) => Math.max(b.w, b.h))),
    fs = Math.max(0.2, Math.min(0.42, span / 32)),
    wallInk = opts.print ? '#5b6470' : 'var(--sp-wall)',
    // La cage d'escalier (ici ou verrouillée depuis un autre étage) compte comme du logement :
    // ses murs ne sont pas des murs extérieurs.
    grid = spGrid(
      items
        .concat(opts.align?.ghosts || [])
        .map((x) => (x.r.shape === 'stair' ? { ...x, fp: { ...x.fp, measured: true } } : x)),
    );
  const shared = sdDrawn(items),
    walls = [],
    rooms = [],
    openings = [],
    labels = [],
    hits = [],
    smallMarks = new Set();
  const at = (it, cls, body, extra = '') =>
    '<g class="' +
    cls +
    '" data-sp-of="' +
    esc(it.r.id) +
    '"' +
    extra +
    ' transform="translate(' +
    spNum(it.x) +
    ' ' +
    spNum(it.y) +
    ')">' +
    body +
    '</g>';
  for (const it of items) {
    const r = it.r,
      smoke = spSmoke(r),
      done = spDone(r),
      pts = it.points.map(([x, y]) => [x - it.x, y - it.y]),
      local = pts.map(([x, y]) => spNum(x) + ',' + spNum(y)).join(' ');
    const level =
      opts.mode === 'progress' ? (done ? 'p-done' : 'p-todo') : smoke === null ? 'sx' : 's' + smoke;
    const fill = opts.print
      ? opts.mode === 'progress'
        ? done
          ? '#2f8a4e'
          : '#c99a00'
        : smoke === null
          ? '#9aa3ad'
          : SP_PRINT_SMOKE[smoke]
      : null;
    const m = it.fp.measured && r.shape !== 'stair' ? C.measure(r) : null;
    const sub =
      r.shape === 'stair'
        ? 'escalier'
        : !it.fp.measured
          ? 'à relever'
          : m && Number.isFinite(m.area)
            ? fmt(m.area) + ' m²'
            : '';
    const ext = it.fp.measured ? spExterior(it, grid) : [];
    if (ext.length)
      walls.push(
        at(
          it,
          'sp-wall sp-ext',
          ext
            .flatMap((e) =>
              e.segs.map(([t0, t1]) => {
                // Prolongé de l'épaisseur aux deux bouts pour fermer les angles.
                const d = SP_WALL_DRAW / 2 + SP_EXT,
                  a = pts[e.i],
                  p0 = [a[0] + e.u[0] * (t0 - d), a[1] + e.u[1] * (t0 - d)],
                  p1 = [a[0] + e.u[0] * (t1 + d), a[1] + e.u[1] * (t1 + d)];
                return (
                  '<polygon points="' +
                  [
                    p0,
                    p1,
                    [p1[0] + e.o[0] * d, p1[1] + e.o[1] * d],
                    [p0[0] + e.o[0] * d, p0[1] + e.o[1] * d],
                  ]
                    .map((q) => spNum(q[0]) + ',' + spNum(q[1]))
                    .join(' ') +
                  '" fill="' +
                  wallInk +
                  '"/>'
                );
              }),
            )
            .join(''),
        ),
      );
    if (it.fp.measured)
      walls.push(
        at(
          it,
          'sp-wall',
          '<polygon points="' +
            local +
            '" fill="' +
            wallInk +
            '" stroke="' +
            wallInk +
            '" stroke-width="' +
            SP_WALL_DRAW +
            '" stroke-linejoin="miter"/>',
        ),
      );
    rooms.push(
      at(
        it,
        'sp-room ' +
          level +
          (it.fp.measured ? '' : ' is-todo') +
          (opts.sel === r.id ? ' is-sel' : ''),
        '<polygon class="sp-base" points="' +
          local +
          '" fill="' +
          (opts.print ? '#ffffff' : 'var(--paper)') +
          '"/><polygon class="sp-shape" points="' +
          local +
          '"' +
          (fill ? ' fill="' + fill + '" fill-opacity="0.32"' : '') +
          (opts.sel === r.id
            ? ' stroke-width="3.5"'
            : it.fp.measured
              ? ' stroke="none"'
              : ' stroke-width="2" stroke-dasharray="6 4"' +
                (opts.print ? ' stroke="#5b6470"' : '')) +
          ' vector-effect="non-scaling-stroke"/>',
        ' data-sp-room="' + esc(r.id) + '"',
      ),
    );
    openings.push(at(it, 'sp-open', spOpenings(it, pts, opts.print, ext, shared)));
    // 0.62.0 : toucher une porte ou une fenêtre pour la glisser le long des murs de sa pièce.
    if (!opts.print)
      for (const g of spOpeningGeo(it, pts)) {
        if ((g.o.qty || 1) > 1) continue;
        const ln = (cls, extra) =>
          '<line class="' +
          cls +
          '" x1="' +
          spNum(g.p0[0] - g.n[0] * 0.08) +
          '" y1="' +
          spNum(g.p0[1] - g.n[1] * 0.08) +
          '" x2="' +
          spNum(g.p1[0] - g.n[0] * 0.08) +
          '" y2="' +
          spNum(g.p1[1] - g.n[1] * 0.08) +
          '" vector-effect="non-scaling-stroke"' +
          extra +
          '/>';
        hits.push(
          at(
            it,
            'sp-op' + (opts.selOp === g.o.id ? ' is-sel' : ''),
            (opts.selOp === g.o.id ? ln('sp-op-glow', '') : '') +
              ln(
                'sp-op-hit',
                ' data-sp-op="' + esc(g.o.id) + '" data-sp-op-room="' + esc(r.id) + '"',
              ),
          ),
        );
      }
    // AvG 19/12 : pas de cotes de murs sur le plan d'ensemble (le nom et les m² suffisent).
    const name = r.name || 'Pièce',
      lb = spLabel(pts, it.w, it.h, name, sub, fs, SP_WALL_DRAW / 2 + 0.04),
      tall = lb.lines.length * lb.nameFs * 1.25 + lb.subFs * 1.3,
      half = Math.max(
        ...lb.lines.map((l) => l.length * lb.nameFs * 0.32),
        sub.length * lb.subFs * 0.3,
      ),
      fit = spLabelFit(
        pts,
        lb,
        half,
        tall,
        lb.lines.length * lb.nameFs * 1.25,
        marks,
        it,
        spMarkRadius(fs),
      ),
      top = fit.top;
    lb.nameFs *= fit.text;
    lb.subFs *= fit.text;
    if (fit.mark < 1) fit.near.forEach((i) => smallMarks.add(i));
    labels.push(
      at(
        it,
        'sp-label',
        lb.lines
          .map(
            (line, k) =>
              '<text class="sp-name" x="' +
              spNum(lb.x) +
              '" y="' +
              spNum(top + lb.nameFs * (1.25 * k + 0.95)) +
              '" font-size="' +
              spNum(lb.nameFs) +
              '" text-anchor="middle"' +
              (opts.print ? ' fill="#14181f"' : '') +
              '>' +
              esc(line) +
              '</text>',
          )
          .join('') +
          (sub && fit.sub
            ? '<text class="sp-sub" x="' +
              spNum(lb.x) +
              '" y="' +
              spNum(top + lb.lines.length * lb.nameFs * 1.25 + lb.subFs * 1.05) +
              '" font-size="' +
              spNum(lb.subFs) +
              '" text-anchor="middle"' +
              (opts.print ? ' fill="#4a5361"' : '') +
              '>' +
              esc(sub) +
              '</text>'
            : ''),
      ),
    );
  }
  const markOut = marks.map((mk, i) => {
    const k = SP_MARK[mk.kind],
      rad = spMarkRadius(fs) * (smallMarks.has(i) ? SP_SMALL : 1);
    return (
      '<g class="sp-mark' +
      (opts.selMark === i ? ' is-sel' : '') +
      '" data-sp-mark="' +
      i +
      '" transform="translate(' +
      spNum(mk.x) +
      ' ' +
      spNum(mk.y) +
      ')"><circle r="' +
      spNum(rad) +
      '" fill="#fff" stroke="' +
      k.color +
      '" stroke-width="' +
      (opts.selMark === i ? 4 : 2.5) +
      '" vector-effect="non-scaling-stroke"/><text y="' +
      spNum(rad * 0.38) +
      '" font-size="' +
      spNum(rad * 1.1) +
      '" text-anchor="middle">' +
      k.icon +
      '</text></g>'
    );
  });
  const ghosts = spAlignSvg(fs, opts);
  const overlaps = spOverlaps(items, opts.print),
    pts = (P) => P.map(([x, y]) => spNum(x) + ',' + spNum(y)).join(' '),
    over = overlaps
      .map(
        ([A, B], k) =>
          '<clipPath id="sp-clip' +
          (opts.print ? 'p' : '') +
          k +
          '"><polygon points="' +
          pts(A.points) +
          '"/></clipPath><polygon clip-path="url(#sp-clip' +
          (opts.print ? 'p' : '') +
          k +
          ')" points="' +
          pts(B.points) +
          '" fill="url(#sp-over' +
          (opts.print ? '-p' : '') +
          ')" stroke="#d93025" stroke-width="2" vector-effect="non-scaling-stroke"/>',
      )
      .join('');
  const hatch =
    '<defs><pattern id="sp-over' +
    (opts.print ? '-p' : '') +
    '" width="0.25" height="0.25" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="0.25" height="0.25" fill="#d93025" fill-opacity="0.25"/><line x1="0" y1="0" x2="0" y2="0.25" stroke="#d93025" stroke-width="0.08"/></pattern><pattern id="sp-hatch' +
    (opts.print ? '-p' : '') +
    '" width="0.2" height="0.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="0.2" height="0.2" fill="' +
    (opts.print ? '#eef1f5' : 'var(--soft)') +
    '"/><line x1="0" y1="0" x2="0" y2="0.2" stroke="' +
    (opts.print ? '#9aa3ad' : 'var(--sub)') +
    '" stroke-width="0.05"/></pattern></defs>';
  return {
    svg:
      hatch +
      '<g class="sp-layer-walls">' +
      walls.join('') +
      '</g>' +
      spVoids(items, opts.print, grid).replace(
        /url\(#sp-hatch\)/g,
        opts.print ? 'url(#sp-hatch-p)' : 'url(#sp-hatch)',
      ) +
      '<g class="sp-layer-rooms">' +
      rooms.join('') +
      '</g>' +
      (over ? '<g class="sp-layer-over">' + over + '</g>' : '') +
      ghosts +
      (opts.walls || '') +
      '<g class="sp-layer-open">' +
      openings.join('') +
      '</g><g class="sp-layer-labels">' +
      labels.join('') +
      '</g>' +
      (hits.length ? '<g class="sp-layer-ophit">' + hits.join('') + '</g>' : '') +
      markOut.join(''),
    items,
    overlaps: overlaps.length,
  };
}

// Page du rapport PDF : un plan par étage dont le plan a été utilisé (pièce placée ou repère).
export function sitePlanUsed(f) {
  return (f.marks || []).length > 0 || f.rooms.some((r) => r.plan);
}
// Cartouche en bas de la page plan (AvG 19/12, sans échelle : « on n'est pas archi ») : tout vient
// du dossier, rien à saisir ; une case vide affiche un tiret.
function spCartouche(p, place) {
  const mission = C.missionOf(p),
    appel = C.appelOf(p),
    cell = (label, value, cls = '') =>
      '<div class="' + cls + '"><b>' + label + '</b>' + (value ? esc(value) : '—') + '</div>';
  return (
    '<div class="rp-site-cart">' +
    '<div class="rp-site-cart-main"><b>Dossier</b>' +
    esc(mission.client || p.name || 'Relevé') +
    (mission.adresse ? '<small>' + esc(mission.adresse) + '</small>' : '') +
    '</div>' +
    cell('Niveau', place) +
    cell('Date de visite', appel.rdv ? rpDate(appel.rdv) : '') +
    cell('Mission', mission.ref) +
    cell('Sinistre', mission.sinistres.join(', ')) +
    '</div><div class="rp-site-note">Plan assemblé à partir des relevés de chaque pièce, approximatif et non contractuel.</div>'
  );
}
export function sitePlanReportPages(p) {
  const pages = [];
  for (const b of p.buildings)
    for (const f of b.floors) {
      if (!sitePlanUsed(f)) continue;
      const align = spAlign(b, f),
        { svg, items } = sitePlanContent(f, { print: true, align }),
        bb = spBounds(items.concat(align.ghosts), f.marks),
        pad = 0.4;
      const place = [
        p.buildings.length > 1 ? placeLabel(p.buildings, b, 'Bâtiment') : '',
        f.name || (b.floors.length > 1 ? placeLabel(b.floors, f, 'Niveau') : ''),
      ]
        .filter(Boolean)
        .join(' · ');
      const kinds = [...new Set((f.marks || []).map((m) => m.kind))];
      pages.push(
        '<section class="rp-page rp-site-plan"><header class="rp-room-head"><h1>Plan d’ensemble' +
          (place ? ' — ' + esc(place) : '') +
          '</h1><span class="rp-muted">assemblé à partir des relevés de chaque pièce</span></header>' +
          '<div class="rp-box rp-site-svg"><svg viewBox="' +
          [bb.x - pad, bb.y - pad, bb.w + 2 * pad, bb.h + 2 * pad].map(spNum).join(' ') +
          '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Plan d’ensemble">' +
          svg +
          '</svg></div><div class="rp-legend rp-site-legend">' +
          C.ENFUMAGE.map(
            (l, i) =>
              '<span><i style="background:' +
              SP_PRINT_SMOKE[i] +
              ';opacity:.55"></i>' +
              esc(l) +
              '</span>',
          ).join('') +
          '<span><i style="background:#9aa3ad;opacity:.55"></i>Non renseigné</span>' +
          '<span><i style="background:' +
          SP_DOOR.fill +
          ';border:0.4mm solid ' +
          SP_DOOR.stroke +
          ';height:1.6mm"></i>Porte</span>' +
          '<span><i style="background:#fff;border:0.4mm solid #1f5fbf;height:1.6mm"></i>Fenêtre</span>' +
          kinds
            .map((k) => '<span>' + SP_MARK[k].icon + ' ' + esc(SP_MARK[k].label) + '</span>')
            .join('') +
          '</div>' +
          spCartouche(p, place) +
          '</section>',
      );
    }
  return pages.join('');
}
