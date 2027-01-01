/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Plan d'ensemble d'un étage (0.49.0, AvG 19/12, piste A) : les pièces arrivent à l'échelle
// d'après leurs cotes, on les fait glisser au doigt ; couleurs d'enfumage ; repères du départ
// du sinistre (feu ou eau). Rien d'obligatoire : sans y toucher, les pièces sont rangées seules.

import { C, esc, refreshIcons } from './base.js';
import { ctx } from './state.js';
import { mutate } from './navigation.js';
import { closeSheets, placeLabel } from './visit.js';
import { render } from './room.js';
import { SP_MARK, spBounds, spNum } from './site-plan-geometry.js';
import { sitePlanContent, spAlign } from './site-plan-draw.js';
import {
  SD_WIDTHS,
  sdDoubleHtml,
  sdDoubles,
  sdFollow,
  sdJoin,
  sdNeighbour,
  sdPairs,
  sdPlaces,
} from './shared-doors.js';
import {
  ppAround,
  ppChosen,
  ppForgetDoors,
  ppHint,
  ppRows,
  ppTray,
  ppWaiting,
  ppWallsSvg,
} from './plan-pose.js';

export const sitePlanDialog = document.createElement('dialog');
// État d'affichage seulement (rien d'enregistré) : étage, couleurs, sélection, repère à poser,
// cadrage (viewBox en mètres).
export let sitePlan = null;
export function keepSitePlan(next) {
  sitePlan = next;
}

// ── Écran « Plan d'ensemble » ─────────────────────────────────────────────────────────────
export function spFloor() {
  const { b } = ctx();
  return b?.floors.find((x) => x.id === sitePlan?.fid) || null;
}
export function spFit(f) {
  const bb = spBounds(ppAround(f), f.marks),
    pad = 1;
  sitePlan.userView = false;
  sitePlan.vb = {
    x: bb.x - pad,
    y: bb.y - pad,
    w: Math.max(6, bb.w + 2 * pad),
    h: Math.max(5, bb.h + 2 * pad),
  };
}
export function openSitePlan() {
  const { f } = ctx();
  if (!f) return;
  if (typeof closeSheets === 'function') closeSheets();
  sitePlan = {
    fid: f.id,
    mode: 'smoke',
    sel: null,
    selMark: null,
    op: null,
    arm: null,
    vb: null,
    rows: ppRows(f),
    wall: null,
    host: new Map(),
    past: [],
  };
  spFit(f);
  // Portes jamais placées à la main (saisies dans Ouvertures) : mises face à face d'office.
  const before = JSON.stringify(sdPlaces(f)),
    trial = C.copy(f);
  sdJoin(trial, { floatOnly: true });
  if (JSON.stringify(sdPlaces(trial)) !== before) mutate(() => sdJoin(f, { floatOnly: true }));
  renderSitePlan();
  if (!sitePlanDialog.open) sitePlanDialog.showModal();
}
// Couleurs, départs de sinistre, porte, puis « Annuler » (ou « Recoller » s'il n'y a rien à
// annuler).
const SP_UNDO =
  '<button type="button" class="sp-arm cursor-interaction" data-sp-untidy title="Revient au geste d’avant">↶ Annuler</button>';
function spToolbar(tidyBtn) {
  return (
    '<div class="sp-bar"><div class="sp-seg" role="group" aria-label="Couleurs">' +
    [
      ['smoke', 'Enfumage'],
      ['progress', 'Avancement'],
    ]
      .map(
        ([k, l]) =>
          '<button type="button" class="cursor-interaction' +
          (sitePlan.mode === k ? ' on' : '') +
          '" data-sp-mode="' +
          k +
          '" aria-pressed="' +
          (sitePlan.mode === k) +
          '">' +
          l +
          '</button>',
      )
      .join('') +
    '</div>' +
    Object.entries(SP_MARK)
      .map(
        ([k, v]) =>
          '<button type="button" class="sp-arm cursor-interaction' +
          (sitePlan.arm === k ? ' on' : '') +
          '" data-sp-arm="' +
          k +
          '" aria-pressed="' +
          (sitePlan.arm === k) +
          '">' +
          '<i data-lucide="' +
          v.sign +
          '" aria-hidden="true"></i>' +
          esc(v.label) +
          '</button>',
      )
      .join('') +
    '<button type="button" class="sp-arm sp-arm-door cursor-interaction' +
    (sitePlan.arm === 'porte' ? ' on' : '') +
    '" data-sp-arm="porte" aria-pressed="' +
    (sitePlan.arm === 'porte') +
    '" title="Poser une porte sur un mur : elle est créée dans les deux pièces"><i data-lucide="door-open" aria-hidden="true"></i>Porte</button>' +
    (sitePlan.past.length ? SP_UNDO : tidyBtn) +
    '</div>'
  );
}
export function renderSitePlan() {
  if (!sitePlan) return;
  const { b } = ctx(),
    f = spFloor();
  if (!f) {
    if (sitePlanDialog.open) sitePlanDialog.close();
    return;
  }
  if (sitePlan.sel && !f.rooms.some((r) => r.id === sitePlan.sel)) sitePlan.sel = null;
  if (sitePlan.selMark !== null && !(f.marks || [])[sitePlan.selMark]) sitePlan.selMark = null;
  const align = spAlign(b, f);
  if (sitePlan.op && !spOpFind(f, sitePlan.op)) sitePlan.op = null;
  const waiting = ppWaiting(f),
    around = ppAround(f);
  if (sitePlan.wall && !(waiting.length && ppChosen(around))) sitePlan.wall = null;
  const vb = sitePlan.vb,
    { svg, items, overlaps } = sitePlanContent(f, {
      mode: sitePlan.mode,
      sel: sitePlan.sel,
      selMark: sitePlan.selMark,
      selOp: sitePlan.op?.oid,
      align,
      walls: waiting.length ? ppWallsSvg(around) : '',
      span: Math.max(vb.w, vb.h) * 0.75,
    }),
    sel = items.find((x) => x.r.id === sitePlan.sel),
    op = sitePlan.op && spOpFind(f, sitePlan.op);
  const floors =
    b.floors.length > 1
      ? '<div class="sp-floors" role="group" aria-label="Étage">' +
        b.floors
          .map(
            (x) =>
              '<button type="button" class="chip cursor-interaction' +
              (x.id === f.id ? ' on' : '') +
              '" data-sp-floor="' +
              esc(x.id) +
              '" aria-pressed="' +
              (x.id === f.id) +
              '">' +
              esc(placeLabel(b.floors, x, 'Niveau')) +
              '</button>',
          )
          .join('') +
        '</div>'
      : '';
  const legend =
    (sitePlan.mode === 'progress'
      ? '<span><i class="p-done"></i>Mesurée</span><span><i class="p-todo"></i>À relever</span>'
      : C.ENFUMAGE.map((l, i) => '<span class="s' + i + '"><i></i>' + esc(l) + '</span>').join('') +
        '<span class="sx"><i></i>Non renseigné</span>') +
    '<span class="sp-key-door"><i></i>Porte</span><span class="sp-key-win"><i></i>Fenêtre</span>' +
    (overlaps ? '<span class="sp-over-key"><i></i>Chevauchement</span>' : '');
  const ghost = align.ghosts[0],
    // Même porte saisie deux fois : la question attend en bas du plan (jamais bloquante).
    doubles = sdDoubles(items).filter((d) => d.sure),
    // Consigne de pose : tant que des pièces attendent dans la liste.
    pose = waiting.length && !sitePlan.arm ? ppHint(around) : null,
    hint = sitePlan.note
      ? esc(sitePlan.note)
      : sitePlan.arm
        ? sitePlan.arm === 'porte'
          ? 'Touchez le mur entre les deux pièces : la porte est créée des deux côtés.'
          : 'Touchez le plan à l’endroit du ' +
            (sitePlan.arm === 'feu' ? 'départ du feu.' : 'départ des eaux.')
        : overlaps
          ? '⚠ Des pièces se chevauchent (en rouge) : touchez « Recoller » ou faites-les glisser.'
          : pose
            ? '<b>' + pose[0] + '</b><small>' + pose[1] + '</small>'
            : ghost
              ? '🔒 L’escalier est posé sur ' +
                esc(placeLabel(b.floors, ghost.home, 'Niveau')) +
                ', au même endroit ici. Touchez une porte ou une fenêtre pour la déplacer.'
              : 'Glissez une pièce pour la déplacer, elle ne peut pas se poser sur une autre. Touchez-la pour la tourner ou l’ouvrir. Deux doigts : zoom.',
    tidyBtn =
      '<button type="button" class="sp-arm cursor-interaction" data-sp-tidy title="Recolle les pièces placées à leurs voisines"><i data-lucide="magnet" aria-hidden="true"></i>Recoller</button>';
  const actions = op
    ? spOpBar(f, op)
    : sel
      ? '<button type="button" class="cursor-interaction" data-sp-rotate>↻ Tourner</button>' +
        '<button type="button" class="cursor-interaction" data-sp-flip><i data-lucide="flip-horizontal-2" aria-hidden="true"></i>Miroir</button>' +
        (sel.placed
          ? '<button type="button" class="cursor-interaction" data-pp-out="' +
            esc(sel.r.id) +
            '">Retirer</button>'
          : '') +
        '<button type="button" class="primary cursor-interaction" data-sp-open="' +
        esc(sel.r.id) +
        '">Ouvrir ' +
        esc(sel.r.name || 'la pièce') +
        ' ›</button>'
      : sitePlan.selMark !== null
        ? '<button type="button" class="cursor-interaction" data-sp-unmark>Retirer ce repère</button>'
        : doubles.length && !sitePlan.arm && !waiting.length
          ? sdDoubleHtml(doubles[0])
          : '<p class="sp-hint' +
            (sitePlan.note ? ' is-note' : '') +
            '" role="status">' +
            hint +
            '</p>' +
            (overlaps && !sitePlan.arm ? tidyBtn : '') +
            (items.some((x) => x.placed) && !sitePlan.arm
              ? '<button type="button" class="pp-again cursor-interaction" data-pp-again>Recommencer</button>'
              : // Plan vidé : la barre du haut est cachée, mais on peut encore revenir en arrière.
                !items.length && sitePlan.past.length
                ? SP_UNDO
                : '');
  sitePlanDialog.innerHTML =
    '<div class="sp-head"><button type="button" class="cursor-interaction" data-sp-close aria-label="Fermer le plan d’ensemble">‹ Retour</button><div class="sp-title"><b>Plan d’ensemble</b><small>' +
    esc(placeLabel(b.floors, f, 'Niveau')) +
    ' · ' +
    (waiting.length
      ? items.length + ' sur ' + (items.length + waiting.length) + ' posées'
      : items.length + ' pièce' + (items.length > 1 ? 's' : '')) +
    '</small></div><button type="button" class="cursor-interaction" data-sp-fit title="Voir tout le plan">⤢ Tout voir</button></div>' +
    floors +
    (items.length ? spToolbar(tidyBtn) : '') +
    '<div class="sp-canvas' +
    (sitePlan.arm ? ' is-arm' : '') +
    '"><svg class="sp-svg" viewBox="' +
    [vb.x, vb.y, vb.w, vb.h].map(spNum).join(' ') +
    '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Plan d’ensemble de l’étage"><defs><pattern id="sp-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M 1 0 L 0 0 0 1" fill="none" class="sp-gridline" stroke-width="1" vector-effect="non-scaling-stroke"/></pattern></defs><rect class="sp-bg" x="' +
    spNum(vb.x - vb.w * 4) +
    '" y="' +
    spNum(vb.y - vb.h * 4) +
    '" width="' +
    spNum(vb.w * 9) +
    '" height="' +
    spNum(vb.h * 9) +
    '" fill="url(#sp-grid)"/>' +
    svg +
    '</svg></div>' +
    (waiting.length
      ? ppTray(f, waiting)
      : '<div class="sp-legend">' +
        legend +
        ((f.marks || []).length
          ? [...new Set(f.marks.map((m) => m.kind))]
              .map((k) => '<span>' + SP_MARK[k].icon + ' ' + esc(SP_MARK[k].label) + '</span>')
              .join('')
          : '') +
        '</div>') +
    '<div class="sp-actions">' +
    actions +
    '</div>';
  refreshIcons();
}
// ── 0.62.0 (AvG 21/12) : portes et fenêtres déplacées sur le plan d'ensemble ─────────────
// Même geste que sur le plan de la pièce (0.56.0) : on la touche, on la glisse le long des murs
// de sa pièce (elle peut changer de mur). Tout est écrit aussitôt dans l'onglet Ouvertures
// (o.wall, o.offset) ; « Annuler » revient à la place d'avant. Une porte commune à deux pièces
// (même endroit, même sens) suit des deux côtés. Rien n'est écrit sur le plan (ni distance ni cote).
export const spWallIndex = (o) => (/^wall[A-Z]$/.test(o.wall) ? o.wall.charCodeAt(4) - 65 : -1);
export function spOpFind(f, sel) {
  const it = C.planLayout(f).find((x) => x.r.id === sel.rid),
    o = it?.r.openings?.find((x) => x.id === sel.oid);
  return it && o ? { it, o } : null;
}
export function spOpWalls(it) {
  return it.points.map((a, i) => {
    const b = it.points[(i + 1) % it.points.length];
    return [a[0], a[1], b[0], b[1], Math.hypot(b[0] - a[0], b[1] - a[1])];
  });
}
// Porte de la pièce voisine au même endroit (centres à moins de 35 cm, murs face à face).
export function spOpTwin(items, it, o) {
  for (const p of sdPairs(items)) {
    if (p.a.o === o) return { it: p.b.it, o: p.b.o };
    if (p.b.o === o) return { it: p.a.it, o: p.a.o };
  }
  return null;
}
export function spOpSelect(f, sel) {
  const found = spOpFind(f, sel);
  if (!found) return null;
  const twin = spOpTwin(C.planLayout(f), found.it, found.o);
  return {
    ...sel,
    before: {
      wall: found.o.wall,
      offset: found.o.offset,
      auto: found.o.auto,
      twin: twin
        ? {
            rid: twin.it.r.id,
            oid: twin.o.id,
            wall: twin.o.wall,
            offset: twin.o.offset,
            auto: twin.o.auto,
          }
        : null,
    },
  };
}
// Pose l'ouverture sur le mur i (start = début en mètres, null = au milieu) ; la porte de la
// pièce voisine suit si elle était au même endroit.
export function spOpApply(f, sel, i, start) {
  const items = C.planLayout(f),
    it = items.find((x) => x.r.id === sel.rid),
    o = it?.r.openings?.find((x) => x.id === sel.oid);
  if (!o) return;
  const twin = spOpTwin(items, it, o);
  mutate(
    () => {
      o.wall = C.wallKey(i);
      if (start === null) delete o.offset;
      else o.offset = start;
      sdFollow(it, o, twin);
      ppForgetDoors([o.id, twin?.o.id]);
    },
    () => {
      render();
      renderSitePlan();
    },
  );
}
// Petit mot sous le plan (les messages de l'appli sont cachés derrière la fenêtre du plan).
export function spNote(text) {
  if (!sitePlan) return;
  sitePlan.note = text;
  sitePlan.op = null;
  sitePlan.sel = null;
  sitePlan.selMark = null;
  renderSitePlan();
}
function spOpBar(f, found) {
  const { it, o } = found,
    sel = sitePlan.op,
    wl = spOpWalls(it)[spWallIndex(o)],
    vertical = wl && Math.abs(wl[3] - wl[1]) > Math.abs(wl[2] - wl[0]),
    changed = sel.before.wall !== o.wall || (sel.before.offset ?? null) !== (o.offset ?? null),
    multi = (o.qty || 1) > 1,
    items = C.planLayout(f),
    twin = spOpTwin(items, it, o),
    // Porte relevée d'un seul côté alors qu'une pièce est juste derrière.
    facing = twin
      ? null
      : sdNeighbour(
          items,
          items.find((x) => x.r === it.r),
          o,
        ),
    btn = (attr, label, extra = '') =>
      '<button type="button" class="cursor-interaction" ' +
      attr +
      extra +
      '>' +
      label +
      '</button>';
  return (
    '<strong class="sp-op-name">' +
    esc(
      (o.type || 'Ouverture') +
        ' · ' +
        (it.r.name || 'Pièce') +
        (twin ? ' ↔ ' + (twin.it.r.name || 'Pièce') : ' · mur ' + o.wall.slice(4)),
    ) +
    '</strong>' +
    (sel.fresh
      ? '<span class="sp-widths" role="group" aria-label="Largeur de la porte">' +
        SD_WIDTHS.map((w) =>
          btn(
            'data-sp-op-width="' + w + '" aria-pressed="' + (o.width === w) + '"',
            Math.round(w * 100),
            o.width === w ? ' data-on' : '',
          ),
        ).join('') +
        '</span>'
      : '') +
    (facing
      ? btn('data-sp-op-other', '＋ Aussi côté ' + esc(facing.it.r.name || 'pièce voisine'))
      : '') +
    (multi
      ? '<span class="sp-hint">×' + (o.qty || 1) + ', réparties sur le mur</span>'
      : btn('data-sp-op-step="-1"', vertical ? '▲' : '◀', ' aria-label="Déplacer de 10 cm"') +
        btn('data-sp-op-step="1"', vertical ? '▼' : '▶', ' aria-label="Déplacer de 10 cm"') +
        btn('data-sp-op-middle', '↺ Au milieu', Number.isFinite(o.offset) ? '' : ' disabled')) +
    (changed || sel.fresh ? btn('data-sp-op-undo', '↶ Annuler') : '') +
    '<button type="button" class="primary cursor-interaction" data-sp-op-done>✓ Valider</button>'
  );
}
export function spSvg() {
  return sitePlanDialog.querySelector('.sp-svg');
}
export function spPoint(e, matrix) {
  const svg = spSvg(),
    m = matrix || svg.getScreenCTM().inverse(),
    pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
  return { x: pt.x, y: pt.y };
}
export function spSetViewBox() {
  const vb = sitePlan.vb;
  spSvg()?.setAttribute('viewBox', [vb.x, vb.y, vb.w, vb.h].map(spNum).join(' '));
}
export function spZoom(factor, at) {
  const vb = sitePlan.vb,
    w = Math.min(200, Math.max(2, vb.w * factor)),
    k = w / vb.w;
  sitePlan.vb = { x: at.x - (at.x - vb.x) * k, y: at.y - (at.y - vb.y) * k, w, h: vb.h * k };
  sitePlan.userView = true;
  spSetViewBox();
}
