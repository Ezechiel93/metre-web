/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// 0.56.0 (AvG, 20/12) : déplacer une porte ou une fenêtre sur le plan de la pièce.
// On la touche, on la glisse n'importe où sur le contour : elle se colle au mur le plus proche
// et change de mur si besoin (o.wall, o.offset en mètres depuis le début du mur). Flèches pour
// ajuster de 10 cm, « Au milieu » pour revenir au placement par défaut, « Annuler » pour
// revenir à la position d'avant. Rien n'est écrit sur le plan (ni distance ni dimension).
// Rien d'obligatoire : sans offset, l'ouverture reste au milieu de son mur comme avant.

import { C, esc, message, q, qa } from './base.js';
import { ctx, draftOwner, editingOpening } from './state.js';
import { mutate } from './navigation.js';
import { openingMarksInner } from './free-plan.js';
import { unpickWall } from './visit.js';
import { rememberOpening, render } from './room.js';
import { spOpTwin } from './site-plan.js';
import { sdFollow } from './shared-doors.js';

const OM_STEP = 0.1;
const omBar = document.createElement('div');
let omSelected = null, // id de l'ouverture choisie
  omBefore = null, // { wall, offset } au moment du choix, pour « Annuler »
  omDrag = null,
  omRepeat = null;

export const omRound = (v) => Math.round(v * 100) / 100;
const omOpening = () => ctx().r?.openings?.find((o) => o.id === omSelected) || null;
const omQty = (o) => Math.max(1, Math.min(10, o.qty || 1));
const omLabel = (o) => (o.type || 'Ouverture') + ' · Mur ' + String(o.wall || '').slice(4);

// Zones de toucher (larges, invisibles) au-dessus des murs cliquables, et géométrie des murs
// (coordonnées du plan + longueur réelle) pour coller l'ouverture au mur le plus proche.
export function openingHits(r, points, lengths) {
  const walls = points.map((a, i) => {
    const b = points[(i + 1) % points.length];
    return [a[0], a[1], b[0], b[1], lengths[i]];
  });
  let html = '<g class="plan-walls-data" data-walls="' + esc(JSON.stringify(walls)) + '"></g>';
  for (const o of r.openings || []) {
    const i = String(o.wall || '').charCodeAt(4) - 65,
      wl = walls[i];
    if (!wl || !(wl[4] > 0) || !(o.width > 0)) continue;
    const [x1, y1, x2, y2] = omSpanPoints(wl, omStart(o, wl[4]), Math.min(o.width, wl[4]));
    html +=
      '<line class="plan-opening-hit' +
      (o.id === omSelected ? ' is-selected' : '') +
      '" data-opening-move="' +
      esc(o.id) +
      '" x1="' +
      x1 +
      '" y1="' +
      y1 +
      '" x2="' +
      x2 +
      '" y2="' +
      y2 +
      '"><title>' +
      esc(o.type + ' : toucher puis glisser pour déplacer') +
      '</title></line>';
  }
  return html;
}
// Ouvertures à dessiner : celles de la pièce, avec celle du formulaire telle qu'elle est saisie.
export function omShown(r) {
  const list = (r.openings || []).map((o) => ({ ...o, current: o.id === omSelected }));
  if (r.id !== draftOwner || q('#mw-opening-form').hidden) return list;
  const width = Number(q('#mw-opening-width').value),
    draft = {
      type: q('#mw-opening-type').value,
      wall: q('#mw-opening-wall').value,
      qty: Number(q('#mw-opening-qty').value) || 1,
      current: true,
    },
    old = list.find((o) => o.id === editingOpening);
  if (width > 0) draft.width = width >= 10 ? width / 100 : width; // saisie en cm
  if (!old) return draft.width ? [...list, { id: 'draft', ...draft }] : list;
  if (old.wall !== draft.wall) delete old.offset;
  Object.assign(old, draft);
  return list;
}
// Redessine seulement les ouvertures (pendant la frappe dans le formulaire).
export function omRepaint() {
  const r = ctx().r;
  if (!r) return;
  for (const svg of qa('#mw-plan, #mw-free-canvas')) {
    const box = svg.querySelector('.plan-openings'),
      walls = omWalls(svg);
    if (box && walls.length)
      box.innerHTML = openingMarksInner(
        r,
        walls.map((w) => [w[0], w[1]]),
        walls.map((w) => w[4]),
      );
  }
}
// Début de l'ouverture sur son mur (m), comme le dessin : distance relevée ou centrée.
export function omStart(o, L) {
  const w = Math.min(o.width, L);
  return Number.isFinite(o.offset) && o.offset >= 0 ? Math.min(o.offset, L - w) : (L - w) / 2;
}
export function omSpanPoints(wl, start, w) {
  const [ax, ay, bx, by, L] = wl,
    at = (t) => [ax + (bx - ax) * t, ay + (by - ay) * t];
  return [...at(start / L), ...at((start + w) / L)];
}
function omWalls(svg) {
  try {
    return JSON.parse(svg.querySelector('.plan-walls-data')?.dataset.walls || '[]');
  } catch {
    return [];
  }
}
function omPoint(svg, e) {
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
  return [p.x, p.y];
}
// Mur le plus proche du doigt parmi ceux où l'ouverture tient, et position le long du mur.
export function omNearest(walls, p, o, grab) {
  let best = null;
  walls.forEach((wl, i) => {
    const [ax, ay, bx, by, L] = wl,
      need = o.width * omQty(o);
    if (!(L > 0) || need > L + 1e-9) return;
    const dx = bx - ax,
      dy = by - ay,
      len2 = dx * dx + dy * dy || 1,
      t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / len2)),
      d = Math.hypot(ax + dx * t - p[0], ay + dy * t - p[1]);
    if (!best || d < best.d) {
      const g = String.fromCharCode(65 + i) === String(o.wall).slice(4) ? grab : o.width / 2;
      best = { d, i, start: omRound(Math.max(0, Math.min(L - o.width, t * L - g))) };
    }
  });
  return best;
}
export function omForget() {
  omSelected = null;
}
export function omSelect(id) {
  omSelected = id;
  const o = omOpening();
  omBefore = o ? { wall: o.wall, offset: o.offset } : null;
  if (o) unpickWall();
  render();
}
export function omCommit(fn) {
  const o = omOpening();
  if (!o) return;
  // Porte commune à deux pièces (plan d'ensemble) : celle d'en face suit.
  const { f, r } = ctx(),
    items = C.planLayout(f).filter((x) => x.placed),
    it = items.find((x) => x.r === r),
    twin = it && spOpTwin(items, it, o);
  mutate(() => {
    fn(o);
    if (it) sdFollow(it, o, twin);
    else delete o.auto;
  });
}
export function omRenderBar() {
  const o = omOpening();
  if (!o) {
    if (omSelected) omSelected = null;
    omBar.hidden = true;
    omBar.innerHTML = '';
    qa('[data-opening-pick]').forEach((n) => n.classList.remove('is-selected'));
    return;
  }
  qa('[data-opening-pick]').forEach((n) =>
    n.classList.toggle('is-selected', n.dataset.openingPick === o.id),
  );
  const svg = q('#mw-plan'),
    wl = omWalls(svg)[String(o.wall).charCodeAt(4) - 65],
    vertical = wl && Math.abs(wl[3] - wl[1]) > Math.abs(wl[2] - wl[0]),
    changed = omBefore && (omBefore.wall !== o.wall || omBefore.offset !== o.offset),
    multi = omQty(o) > 1;
  omBar.hidden = false;
  omBar.innerHTML =
    '<strong>' +
    esc(omLabel(o)) +
    (multi ? ' · ×' + omQty(o) : '') +
    '</strong>' +
    (multi
      ? '<span class="om-note">réparties sur le mur</span>'
      : '<button type="button" data-om-step="-1" aria-label="Déplacer de 10 cm">' +
        (vertical ? '▲' : '◀') +
        '</button><button type="button" data-om-step="1" aria-label="Déplacer de 10 cm">' +
        (vertical ? '▼' : '▶') +
        '</button><button type="button" data-om-middle class="om-text"' +
        (Number.isFinite(o.offset) ? '' : ' disabled') +
        '>↺ Au milieu</button>') +
    (changed ? '<button type="button" data-om-undo class="om-text">↶ Annuler</button>' : '') +
    '<button type="button" data-om-close class="om-close primary" aria-label="Terminer le déplacement">✓ OK</button>';
  // Sens des flèches : à l'écran (gauche/droite ou haut/bas), quel que soit le sens du mur.
  if (wl) {
    const forward = vertical ? wl[3] > wl[1] : wl[2] > wl[0];
    omBar.dataset.flip = forward ? '' : '1';
  }
}
export function omStep(dir) {
  const svg = q('#mw-plan'),
    o = omOpening();
  if (!o || omQty(o) > 1) return;
  const wl = omWalls(svg)[String(o.wall).charCodeAt(4) - 65];
  if (!wl) return;
  const L = wl[4],
    sign = omBar.dataset.flip ? -dir : dir,
    next = omRound(Math.max(0, Math.min(L - o.width, omStart(o, L) + sign * OM_STEP)));
  omCommit((x) => (x.offset = next));
}
function omStopRepeat() {
  clearTimeout(omRepeat);
  clearInterval(omRepeat);
  omRepeat = null;
}
function omDown(e) {
  const hit = e.target.closest?.('[data-opening-move]');
  if (!hit) return;
  const svg = e.currentTarget,
    r = ctx().r,
    o = r?.openings.find((x) => x.id === hit.dataset.openingMove),
    p = omPoint(svg, e);
  if (!o || !p) return;
  e.stopImmediatePropagation();
  // Pas de sélection du texte du plan pendant le geste (souris) ni de défilement (doigt).
  e.preventDefault();
  const walls = omWalls(svg),
    wl = walls[String(o.wall).charCodeAt(4) - 65];
  if (!wl) return;
  const [ax, ay, bx, by, L] = wl,
    dx = bx - ax,
    dy = by - ay,
    t = ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1);
  omDrag = {
    id: o.id,
    svg,
    walls,
    x: e.clientX,
    y: e.clientY,
    moved: false,
    grab: t * L - omStart(o, L),
    target: null,
  };
  svg.setPointerCapture?.(e.pointerId);
}
function omMove(e) {
  if (!omDrag) return;
  e.stopImmediatePropagation();
  if (!omDrag.moved && Math.hypot(e.clientX - omDrag.x, e.clientY - omDrag.y) < 6) return;
  const o = ctx().r?.openings.find((x) => x.id === omDrag.id),
    p = omPoint(omDrag.svg, e);
  if (!o || !p) return;
  if (!omDrag.moved) {
    omDrag.moved = true;
    if (omSelected !== o.id) {
      omSelected = o.id;
      omBefore = { wall: o.wall, offset: o.offset };
      unpickWall();
    }
    omDrag.svg.classList.add('is-moving-opening');
  }
  const best = omNearest(omDrag.walls, p, o, omDrag.grab);
  if (!best) return;
  omDrag.target = best;
  const wl = omDrag.walls[best.i],
    [x1, y1, x2, y2] = omSpanPoints(wl, best.start, o.width);
  omDrag.svg
    .querySelectorAll(
      '[data-opening-move="' +
        CSS.escape(o.id) +
        '"], [data-opening-id="' +
        CSS.escape(o.id) +
        '"]',
    )
    .forEach((n) => {
      n.setAttribute('x1', x1);
      n.setAttribute('y1', y1);
      n.setAttribute('x2', x2);
      n.setAttribute('y2', y2);
    });
  let glow = omDrag.svg.querySelector('.plan-wall-target');
  if (!glow) {
    glow = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    glow.setAttribute('class', 'plan-wall-target');
    omDrag.svg.querySelector('.plan-walls-data')?.before(glow);
  }
  glow.setAttribute('x1', wl[0]);
  glow.setAttribute('y1', wl[1]);
  glow.setAttribute('x2', wl[2]);
  glow.setAttribute('y2', wl[3]);
}
function omUp(e) {
  if (!omDrag) return;
  e.stopImmediatePropagation();
  const d = omDrag;
  omDrag = null;
  d.svg.classList.remove('is-moving-opening');
  d.svg.releasePointerCapture?.(e.pointerId);
  if (!d.moved) {
    omSelect(omSelected === d.id ? null : d.id);
    return;
  }
  if (!d.target) return render();
  const wall = C.wallKey(d.target.i),
    o = ctx().r?.openings.find((x) => x.id === d.id),
    from = o?.wall;
  if (!o) return render();
  mutate(() => {
    o.wall = wall;
    // Plusieurs ouvertures identiques (×2…) : réparties sur le mur, seul le mur change.
    if (omQty(o) > 1) delete o.offset;
    else o.offset = d.target.start;
    // Formulaire ouvert sur cette ouverture : il suit le mur choisi au doigt.
    if (editingOpening === o.id) {
      q('#mw-opening-wall').value = wall;
      rememberOpening();
    }
  });
  if (from !== wall)
    message(
      (o.type || 'Ouverture') +
        ' déplacée sur le mur ' +
        wall.slice(4) +
        '. « Annuler » sous le plan pour revenir.',
    );
}
// Après un geste sur une ouverture, le clic qui suit ne doit pas ouvrir la fiche du mur.
function omSwallowClick(e) {
  if (e.target.closest?.('[data-opening-move]')) e.stopImmediatePropagation();
}

export function setupOpeningMove() {
  omBar.id = 'mw-opening-move';
  omBar.className = 'opening-move';
  omBar.hidden = true;
  omBar.setAttribute('role', 'group');
  omBar.setAttribute('aria-label', 'Déplacer l’ouverture');
  q('#mw-plan-pick').before(omBar);
  ['#mw-plan', '#mw-free-canvas'].forEach((sel) => {
    const svg = q(sel);
    if (!svg) return;
    svg.addEventListener('pointerdown', omDown, true);
    svg.addEventListener('pointermove', omMove, true);
    svg.addEventListener('pointerup', omUp, true);
    svg.addEventListener(
      'pointercancel',
      (e) => {
        if (!omDrag) return;
        omDrag = null;
        svg.classList.remove('is-moving-opening');
        e.stopImmediatePropagation();
        render();
      },
      true,
    );
    svg.addEventListener('click', omSwallowClick, true);
  });
  omBar.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-om-step]');
    if (!b) return;
    const dir = +b.dataset.omStep;
    omStopRepeat();
    omStep(dir);
    // Appui long : l'ouverture continue d'avancer.
    omRepeat = setTimeout(() => (omRepeat = setInterval(() => omStep(dir), 140)), 450);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((t) =>
    omBar.addEventListener(t, omStopRepeat),
  );
  omBar.addEventListener('keydown', (e) => {
    const b = e.target.closest('[data-om-step]');
    if (b && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      omStep(+b.dataset.omStep);
    }
  });
  omBar.addEventListener('click', (e) => {
    if (e.target.closest('[data-om-middle]')) omCommit((o) => delete o.offset);
    else if (e.target.closest('[data-om-undo]') && omBefore)
      omCommit((o) => {
        o.wall = omBefore.wall;
        if (Number.isFinite(omBefore.offset)) o.offset = omBefore.offset;
        else delete o.offset;
      });
    else if (e.target.closest('[data-om-close]')) omSelect(null);
  });
  // Toucher la ligne de l'ouverture dans la liste la choisit aussi (hors boutons).
  q('#mw-openings').addEventListener('click', (e) => {
    const row = e.target.closest('[data-opening-pick]');
    if (!row || e.target.closest('button')) return;
    omSelect(omSelected === row.dataset.openingPick ? null : row.dataset.openingPick);
  });
}

export { omSelected };
