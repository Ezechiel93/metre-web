/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Plan d'ensemble : glisser, recoller, tourner, boutons et zoom (0.49.0).

import { C, message, root } from './base.js';
import { ctx } from './state.js';
import { mutate, navigate } from './navigation.js';
import { placeLabel } from './visit.js';
import { render } from './room.js';
import { spNum, spOpeningGeo, spRound } from './site-plan-geometry.js';
import { spAlign } from './site-plan-draw.js';
import {
  keepSitePlan,
  openSitePlan,
  renderSitePlan,
  sitePlan,
  sitePlanDialog,
  spFit,
  spFloor,
  spNote,
  spOpApply,
  spOpFind,
  spOpSelect,
  spOpTwin,
  spOpWalls,
  spPoint,
  spSetViewBox,
  spSvg,
  spWallIndex,
  spZoom,
} from './site-plan.js';
import {
  sdCreate,
  sdDoors,
  sdDoubleClick,
  sdJoin,
  sdNeighbour,
  sdOtherSide,
  sdPairs,
  sdRefresh,
  sdSnap,
  sdUndoCreate,
  sdWidth,
} from './shared-doors.js';
import {
  ppAdd,
  ppAlong,
  ppAround,
  ppAt,
  ppChange,
  ppItems,
  ppNear,
  ppRemove,
  ppRestart,
  ppRound,
  ppRows,
  ppTurned,
  ppUndo,
  ppWaiting,
  ppWallAt,
} from './plan-pose.js';
import { omNearest, omSpanPoints, omStart } from './opening-move.js';

// Enregistre la place d'une pièce. Étage affiché en rangées (voir ppRows) : les autres pièces
// gardent la place où elles étaient rangées (elles ne sautent pas ailleurs).
export function spPlace(f, rid, place) {
  const links = C.stairLinks(ctx().b),
    before = C.planLayout(f).find((x) => x.r.id === rid);
  return ppChange(() => {
    for (const it of ppItems(f))
      if (!it.r.plan) it.r.plan = { x: spRound(it.x), y: spRound(it.y), rot: 0, flip: false };
    // Escalier verrouillé ici : sa place est figée sur son étage dès qu'on pose une pièce autour.
    for (const s of links)
      if (s.floors.includes(f) && !s.r.plan) {
        const g = C.planLayout(s.home).find((x) => x.r === s.r);
        if (g) s.r.plan = { x: spRound(g.x), y: spRound(g.y), rot: 0, flip: false };
      }
    const r = f.rooms.find((x) => x.id === rid);
    if (r) r.plan = { ...r.plan, ...place };
    if (r && before) spShiftLinked(links, f, r, r.plan.x - before.x, r.plan.y - before.y);
    // Ses portes se mettent en face de celles des pièces voisines.
    sdJoin(f, { only: rid });
  });
}
// L'escalier bouge sur son étage : les étages qu'il dessert suivent (pièces placées et repères),
// pour rester alignés sur lui.
function spShiftLinked(links, f, r, dx, dy) {
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return;
  for (const s of links) {
    if (s.home !== f || s.r !== r) continue;
    for (const g of s.floors) {
      for (const x of g.rooms)
        if (x.plan) x.plan = { ...x.plan, x: ppRound(x.plan.x + dx), y: ppRound(x.plan.y + dy) };
      for (const m of g.marks || []) {
        m.x = ppRound(m.x + dx);
        m.y = ppRound(m.y + dy);
      }
    }
  }
}
// Murs horizontaux (axis 1) et verticaux (axis 0) d'un contour : position, étendue, et côté
// extérieur (+1 vers la droite ou le bas).
export function spFaces(points, ox, oy) {
  const turn = points.reduce((s, a, i) => {
    const b = points[(i + 1) % points.length];
    return s + a[0] * b[1] - b[0] * a[1];
  }, 0);
  const out = [];
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      axis = Math.abs(dy) < 1e-6 ? 1 : Math.abs(dx) < 1e-6 ? 0 : -1;
    if (axis < 0) return;
    const o = axis ? ox : oy;
    out.push({
      axis,
      at: axis ? a[1] - oy : a[0] - ox,
      from: Math.min(a[1 - axis], b[1 - axis]) - o,
      to: Math.max(a[1 - axis], b[1 - axis]) - o,
      side: Math.sign(axis ? -dx : dy) * Math.sign(turn),
    });
  });
  return out;
}
// « Recoller » : recolle chaque pièce déjà placée à ses voisines (petits écarts), en partant de
// la plus grande, et sort celle qui en chevauche une autre vers la place libre la plus proche.
// Rien d'enregistré pour les pièces jamais placées.
function spTidy(f) {
  const items = C.planLayout(f)
      .filter((x) => x.placed)
      .sort((a, b) => b.w * b.h - a.w * a.h),
    done = spAlign(ctx().b, f).ghosts,
    moves = new Map();
  for (const it of items) {
    if (done.length) {
      const { x, y } = ppNear(done, it, it.x, it.y);
      moves.set(it.r.id, { x, y });
      it.points = ppAt(it, x, y);
      it.x = x;
      it.y = y;
    }
    done.push(it);
  }
  return moves;
}
let spGesture = null;
const spPointers = new Map();
function spDown(e) {
  if (!sitePlan || e.button > 0) return;
  const svg = spSvg();
  if (!svg || !svg.contains(e.target)) return;
  e.preventDefault();
  svg.setPointerCapture?.(e.pointerId);
  spPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const f = spFloor();
  sitePlan.note = null;
  if (spPointers.size === 2) {
    const [a, b] = [...spPointers.values()];
    spGesture = {
      kind: 'pinch',
      dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      vb: { ...sitePlan.vb },
      mid: spPoint({ clientX: (a.x + b.x) / 2, clientY: (a.y + b.y) / 2 }),
    };
    return;
  }
  const matrix = svg.getScreenCTM().inverse(),
    pt = spPoint(e, matrix),
    roomEl = e.target.closest('[data-sp-room]'),
    markEl = e.target.closest('[data-sp-mark]');
  if (sitePlan.arm) {
    const kind = sitePlan.arm;
    sitePlan.arm = null;
    if (kind === 'porte') {
      spGesture = null;
      sdCreate(f, pt);
      return;
    }
    if ((f.marks || []).length >= C.MAX_PLAN_MARKS) {
      message('Pas plus de ' + C.MAX_PLAN_MARKS + ' repères par étage.', true);
      renderSitePlan();
      return;
    }
    ppChange(() => {
      if (!f.marks) f.marks = [];
      f.marks.push({ x: spRound(pt.x), y: spRound(pt.y), kind });
      sitePlan.selMark = f.marks.length - 1;
      sitePlan.sel = null;
    });
    spGesture = null;
    return;
  }
  const opEl = e.target.closest('[data-sp-op]');
  if (opEl) {
    const sel = { rid: opEl.dataset.spOpRoom, oid: opEl.dataset.spOp },
      found = spOpFind(f, sel);
    if (!found) return;
    const walls = spOpWalls(found.it),
      wl = walls[spWallIndex(found.o)];
    if (!wl) return;
    const [ax, ay, bx, by, L] = wl,
      t =
        ((pt.x - ax) * (bx - ax) + (pt.y - ay) * (by - ay)) /
        ((bx - ax) ** 2 + (by - ay) ** 2 || 1);
    spGesture = {
      kind: 'op',
      sel,
      o: found.o,
      walls,
      matrix,
      at: pt,
      start: pt,
      grab: t * L - omStart(found.o, L),
      it: found.it,
      items: C.planLayout(f),
      snaps: spOpeningGeo(found.it, found.it.points).some(
        (x) => x.o === found.o && x.kind === 'door' && (x.o.qty || 1) === 1,
      ),
      moved: false,
    };
    return;
  }
  if (e.target.closest('[data-sp-ghost]')) {
    const gh = spAlign(ctx().b, f).ghosts[0];
    if (gh)
      message(
        'Escalier verrouillé : il se déplace sur ' +
          placeLabel(ctx().b.floors, gh.home, 'Niveau') +
          ', cet étage suit.',
      );
  }
  if (markEl) {
    const i = Number(markEl.dataset.spMark);
    spGesture = {
      kind: 'mark',
      i,
      el: markEl,
      matrix,
      at: pt,
      start: pt,
      orig: { ...f.marks[i] },
      moved: false,
    };
    return;
  }
  if (roomEl) {
    // L'escalier verrouillé attire et bloque aussi les pièces.
    const items = ppAround(f),
      it = items.find((x) => x.r.id === roomEl.dataset.spRoom);
    if (!it) return;
    spGesture = {
      kind: 'room',
      it,
      items,
      el: roomEl,
      matrix,
      at: pt,
      start: pt,
      pos: { x: it.x, y: it.y },
      moved: false,
    };
    return;
  }
  spGesture = {
    kind: 'pan',
    at: pt,
    cx: e.clientX,
    cy: e.clientY,
    vb: { ...sitePlan.vb },
    moved: false,
  };
}
function spMove(e) {
  if (!spGesture || !spPointers.has(e.pointerId)) return;
  spPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  const g = spGesture,
    svg = spSvg();
  if (g.kind === 'pinch') {
    if (spPointers.size < 2) return;
    const [a, b] = [...spPointers.values()],
      d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    sitePlan.vb = { ...g.vb };
    spZoom(g.dist / d, g.mid);
    return;
  }
  if (g.kind === 'pan') {
    const dx = e.clientX - g.cx,
      dy = e.clientY - g.cy;
    if (Math.hypot(dx, dy) > 6) g.moved = true;
    if (!g.moved) return;
    sitePlan.userView = true;
    const ratio = Math.max(g.vb.w / (svg.clientWidth || 1), g.vb.h / (svg.clientHeight || 1));
    sitePlan.vb = { ...g.vb, x: g.vb.x - dx * ratio, y: g.vb.y - dy * ratio };
    spSetViewBox();
    return;
  }
  const pt = spPoint(e, g.matrix),
    dx = pt.x - g.start.x,
    dy = pt.y - g.start.y;
  const px = Math.max(
    sitePlan.vb.w / (svg.clientWidth || 1),
    sitePlan.vb.h / (svg.clientHeight || 1),
  );
  if (Math.hypot(dx, dy) / px > 6) g.moved = true;
  if (!g.moved) return;
  if (g.kind === 'op') {
    const best = omNearest(g.walls, [pt.x, pt.y], g.o, g.grab);
    if (!best) return;
    // Aimant (AvG 22/12) : se colle à la porte de la pièce voisine quand elle est presque en face.
    const snap =
      g.snaps && !spOpTwin(g.items, g.it, g.o)
        ? sdSnap(g.items, g.it, g.o, best, Math.max(0.3, px * 22))
        : null;
    if (snap) best.start = snap.start;
    g.snap = snap;
    g.target = best;
    const [x1, y1, x2, y2] = omSpanPoints(g.walls[best.i], best.start, g.o.width);
    let ln = svg.querySelector('.sp-op-preview');
    if (!ln) {
      ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      ln.setAttribute('class', 'sp-op-preview');
      ln.setAttribute('vector-effect', 'non-scaling-stroke');
      svg.append(ln);
      svg.classList.add('is-moving-op');
    }
    ln.classList.toggle('is-snap', Boolean(snap));
    ln.setAttribute('x1', x1);
    ln.setAttribute('y1', y1);
    ln.setAttribute('x2', x2);
    ln.setAttribute('y2', y2);
    return;
  }
  if (g.kind === 'mark') {
    g.to = { x: spRound(g.orig.x + dx), y: spRound(g.orig.y + dy) };
    g.el.setAttribute('transform', 'translate(' + spNum(g.to.x) + ' ' + spNum(g.to.y) + ')');
    return;
  }
  const m = ppNear(
    g.items,
    g.it,
    g.pos.x + dx,
    g.pos.y + dy,
    Math.max(0.12, Math.min(0.6, px * 18)),
  );
  g.to = m;
  spSvg().classList.add('is-dragging');
  for (const el of spSvg().querySelectorAll('[data-sp-of="' + CSS.escape(g.it.r.id) + '"]'))
    el.setAttribute('transform', 'translate(' + spNum(m.x) + ' ' + spNum(m.y) + ')');
}
function spUp(e) {
  spPointers.delete(e.pointerId);
  const g = spGesture;
  if (!g) return;
  if (g.kind === 'pinch') {
    if (!spPointers.size) spGesture = null;
    return;
  }
  spGesture = null;
  const f = spFloor();
  // Des pièces attendent : un appui près d'un mur bleu le choisit (ou le quitte).
  if (!g.moved && e.type !== 'pointercancel' && ppWaiting(f).length) {
    const svg = spSvg(),
      px = Math.max(
        sitePlan.vb.w / (svg.clientWidth || 1),
        sitePlan.vb.h / (svg.clientHeight || 1),
      ),
      w = g.at && ppWallAt(ppAround(f), g.at, px);
    if (w) {
      const same = sitePlan.wall?.rid === w.rid && sitePlan.wall.i === w.i;
      Object.assign(sitePlan, { wall: same ? null : w, sel: null, selMark: null, op: null });
      renderSitePlan();
      return;
    }
  }
  if (g.kind === 'pan') {
    if (!g.moved && (sitePlan.sel || sitePlan.selMark !== null || sitePlan.op)) {
      sitePlan.sel = null;
      sitePlan.selMark = null;
      sitePlan.op = null;
      renderSitePlan();
    }
    return;
  }
  if (g.kind === 'op') {
    sitePlan.sel = null;
    sitePlan.selMark = null;
    if (!g.moved) {
      sitePlan.op = sitePlan.op?.oid === g.sel.oid ? null : spOpSelect(f, g.sel);
      renderSitePlan();
      return;
    }
    if (sitePlan.op?.oid !== g.sel.oid) sitePlan.op = spOpSelect(f, g.sel);
    if (!g.target) return renderSitePlan();
    const from = g.o.wall;
    spOpApply(f, sitePlan.op, g.target.i, g.target.start);
    // Reliée par l'aimant : la barre du bas l'affiche (« Chambre ↔ Salon »).
    if (from !== C.wallKey(g.target.i))
      message(
        (g.o.type || 'Ouverture') +
          ' passée sur le mur ' +
          C.wallKey(g.target.i).slice(4) +
          ' : murs recalculés. « Annuler » pour revenir.',
      );
    return;
  }
  if (g.kind === 'mark') {
    sitePlan.sel = null;
    sitePlan.selMark = g.i;
    if (g.moved && g.to) ppChange(() => Object.assign(f.marks[g.i], g.to));
    else renderSitePlan();
    return;
  }
  sitePlan.selMark = null;
  sitePlan.op = null;
  sitePlan.sel = g.it.r.id;
  if (g.moved && g.to) {
    sitePlan.host.delete(g.it.r.id);
    spPlace(f, g.it.r.id, { x: g.to.x, y: g.to.y, rot: g.it.rot, flip: g.it.flip });
    if (!sitePlan.userView) spFit(f);
  }
  renderSitePlan();
}
// Tourner / retourner : la pièce reste contre le mur où elle a été posée, sinon autour de son
// centre, à la place libre la plus proche.
function spTurn(turn, flip) {
  const f = spFloor(),
    it = C.planLayout(f).find((x) => x.r.id === sitePlan.sel);
  if (!it) return;
  const rot = (it.rot + turn) & 3,
    fl = flip ? !it.flip : it.flip,
    t = ppTurned(it, rot, fl),
    items = ppAround(f),
    on = sitePlan.host.get(it.r.id),
    host = on && items.find((x) => x.r.id === on.rid),
    spot =
      (host && ppAlong(items, t, host, on.i)) ||
      ppNear(items, t, it.x + it.w / 2 - t.w / 2, it.y + it.h / 2 - t.h / 2);
  if (spPlace(f, it.r.id, { ...spot, rot, flip: fl }) && !sitePlan.userView) {
    spFit(f);
    renderSitePlan();
  }
}
function spClick(e) {
  const t = e.target.closest('button');
  if (!t || !sitePlan) return;
  const d = t.dataset,
    f = spFloor();
  if (d.spClose !== undefined) {
    sitePlanDialog.close();
    return;
  }
  if (d.sdKeep) {
    if (!sdDoubleClick(f, d, sdRefresh))
      spNote('Ces deux portes ne tiennent pas côte à côte sur ce mur.');
    return;
  }
  sitePlan.note = null;
  if (d.ppAdd) return ppAdd(f, d.ppAdd);
  if (d.ppOut) return ppRemove(f, d.ppOut);
  if (d.ppAgain !== undefined) return ppRestart(f);
  if (d.spFit !== undefined) {
    spFit(f);
    renderSitePlan();
    return;
  }
  if (d.spFloor) {
    keepSitePlan({
      ...sitePlan,
      fid: d.spFloor,
      sel: null,
      selMark: null,
      op: null,
      arm: null,
      wall: null,
    });
    sitePlan.rows = ppRows(spFloor());
    spFit(spFloor());
    renderSitePlan();
    return;
  }
  if (d.spMode) {
    sitePlan.mode = d.spMode;
    renderSitePlan();
    return;
  }
  if (d.spArm) {
    sitePlan.arm = sitePlan.arm === d.spArm ? null : d.spArm;
    sitePlan.sel = null;
    sitePlan.selMark = null;
    sitePlan.op = null;
    renderSitePlan();
    return;
  }
  if (d.spTidy !== undefined) {
    const moves = spTidy(f);
    if (!moves.size) {
      message('Placez d’abord quelques pièces : « Recoller » les colle ensuite.', false);
      return;
    }
    const links = C.stairLinks(ctx().b);
    let doors = null;
    const done = ppChange(() => {
      for (const r of f.rooms)
        if (moves.has(r.id)) {
          const m = moves.get(r.id);
          spShiftLinked(links, f, r, m.x - r.plan.x, m.y - r.plan.y);
          r.plan = { ...r.plan, ...m };
        }
      doors = sdJoin(f);
    });
    if (done && doors?.joined) {
      const items = C.planLayout(f),
        paired = new Set(sdPairs(items).flatMap((p) => [p.a.o, p.b.o])),
        alone = sdDoors(items).filter((x) => !paired.has(x.o) && sdNeighbour(items, x.it, x.o));
      spNote(
        doors.joined +
          (doors.joined > 1 ? ' portes communes mises' : ' porte commune mise') +
          ' en face.' +
          (alone.length
            ? ' ' +
              alone.length +
              (alone.length > 1 ? ' portes sont relevées' : ' porte est relevée') +
              ' d’un seul côté : touchez-la pour l’ajouter en face.'
            : ''),
      );
    }
    return;
  }
  if (d.spUntidy !== undefined) return ppUndo(f);
  if (sitePlan.op && d.spOpWidth) return sdWidth(f, sitePlan.op, +d.spOpWidth);
  if (sitePlan.op && d.spOpOther !== undefined) {
    const found = spOpFind(f, sitePlan.op);
    if (!found) return;
    let side = null;
    const done = mutate(() => {
      side = sdOtherSide(C.planLayout(f), found.it, found.o);
    }, sdRefresh);
    if (!done || !side) spNote('La porte ne tient pas sur le mur de la pièce voisine.');
    return;
  }
  if (sitePlan.op?.fresh && d.spOpUndo !== undefined) return sdUndoCreate(f, sitePlan.op);
  if (sitePlan.op && d.spOpStep) {
    const found = spOpFind(f, sitePlan.op);
    if (!found || (found.o.qty || 1) > 1) return;
    const wl = spOpWalls(found.it)[spWallIndex(found.o)];
    if (!wl) return;
    const [ax, ay, bx, by, L] = wl,
      vertical = Math.abs(by - ay) > Math.abs(bx - ax),
      forward = vertical ? by > ay : bx > ax,
      dir = +d.spOpStep * (forward ? 1 : -1);
    spOpApply(
      f,
      sitePlan.op,
      spWallIndex(found.o),
      Math.round(Math.max(0, Math.min(L - found.o.width, omStart(found.o, L) + dir * 0.1)) * 100) /
        100,
    );
    return;
  }
  if (sitePlan.op && d.spOpMiddle !== undefined) {
    const found = spOpFind(f, sitePlan.op);
    if (found) spOpApply(f, sitePlan.op, spWallIndex(found.o), null);
    return;
  }
  if (sitePlan.op && d.spOpUndo !== undefined) {
    const sel = sitePlan.op,
      put = (o, v) => {
        o.wall = v.wall;
        if (Number.isFinite(v.offset)) o.offset = v.offset;
        else delete o.offset;
        if (v.auto) o.auto = true;
        else delete o.auto;
      };
    mutate(
      () => {
        const a = spOpFind(f, sel);
        if (a) put(a.o, sel.before);
        const t = sel.before.twin && spOpFind(f, sel.before.twin);
        if (t) put(t.o, sel.before.twin);
      },
      () => {
        render();
        renderSitePlan();
      },
    );
    return;
  }
  if (sitePlan.op && d.spOpDone !== undefined) {
    const found = spOpFind(f, sitePlan.op);
    sitePlan.op = null;
    if (found)
      message(
        (found.o.type || 'Ouverture') +
          ' · ' +
          (found.it.r.name || 'pièce') +
          ' : place enregistrée dans l’onglet Ouvertures de la pièce.',
      );
    renderSitePlan();
    return;
  }
  if (d.spRotate !== undefined) return spTurn(1, false);
  if (d.spFlip !== undefined) return spTurn(0, true);
  if (d.spUnmark !== undefined) {
    const i = sitePlan.selMark;
    sitePlan.selMark = null;
    ppChange(() => {
      f.marks.splice(i, 1);
      if (!f.marks.length) delete f.marks;
    });
    return;
  }
  if (d.spOpen) {
    const { b } = ctx();
    sitePlanDialog.close();
    navigate(b.id, f.id, d.spOpen);
  }
}
export function setupSitePlan() {
  sitePlanDialog.id = 'mw-site-plan';
  sitePlanDialog.className = 'site-plan-dialog';
  sitePlanDialog.setAttribute('aria-label', 'Plan d’ensemble');
  root.append(sitePlanDialog);
  sitePlanDialog.addEventListener('click', spClick);
  sitePlanDialog.addEventListener('pointerdown', spDown);
  sitePlanDialog.addEventListener('pointermove', spMove);
  sitePlanDialog.addEventListener('pointerup', spUp);
  sitePlanDialog.addEventListener('pointercancel', spUp);
  sitePlanDialog.addEventListener(
    'wheel',
    (e) => {
      if (!sitePlan || !spSvg()?.contains(e.target)) return;
      e.preventDefault();
      spZoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, spPoint(e));
    },
    { passive: false },
  );
  sitePlanDialog.addEventListener('close', () => {
    keepSitePlan(null);
    spGesture = null;
    spPointers.clear();
  });
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-site-plan]')) openSitePlan();
  });
}
