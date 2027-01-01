/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// 0.82.0 (AvG 29/12, essai au doigt validé) : poser les pièces du plan d'ensemble « le long d'un
// mur ». On touche une première pièce (le couloir), puis un mur bleu, puis les pièces dans
// l'ordre : elles se rangent seules, porte tournée vers ce mur, sans jamais en chevaucher une
// autre. Le même refus de chevauchement sert quand on glisse, tourne ou recolle une pièce.
// Rien n'est enregistré ici en plus de r.plan (place) : mur choisi et retours en arrière vivent
// dans sitePlan, le temps de la fenêtre.

import { C, esc, fmt } from './base.js';
import { ctx } from './state.js';
import { mutate } from './navigation.js';
import { SP_WALL, spBounds, spClash, spInside, spNum, spOpeningGeo } from './site-plan-geometry.js';
import { spAlign } from './site-plan-draw.js';
import { renderSitePlan, sitePlan, spFit, spNote } from './site-plan.js';
import { spFaces, spPlace } from './site-plan-gestures.js';
import {
  sdClamp,
  sdDoors,
  sdPairs,
  sdPlaces,
  sdRefresh,
  sdRestore,
  sdWall,
} from './shared-doors.js';

const PP_PAST = 60;
// Un bout de mur plus court que cela ne reçoit pas de pièce (mètres).
const PP_MIN = 0.55;
const PP_FIRST = /couloir|d[ée]gagement|entr[ée]e|hall|palier|circulation/i;
export const ppRound = (v) => Math.round(v * 100) / 100;

// Pièces dessinées à l'écran : seulement celles posées, les autres attendent dans la liste.
// Exception : un ancien étage avec un départ de feu ou d'eau mais aucune pièce posée garde son
// affichage en rangées (le repère a été mis sur une pièce rangée là).
export const ppRows = (f) => (f.marks || []).length > 0 && !f.rooms.some((r) => r.plan);
export const ppItems = (f) => {
  const items = C.planLayout(f);
  return sitePlan?.rows ? items : items.filter((x) => x.placed);
};
export const ppAround = (f) => ppItems(f).concat(spAlign(ctx().b, f).ghosts);
export function ppWaiting(f) {
  if (sitePlan?.rows) return [];
  const rank = (x) => (PP_FIRST.test(x.r.name || '') ? 0 : 1);
  return C.planLayout(f)
    .filter((x) => !x.placed)
    .sort((a, b) => rank(a) - rank(b));
}

// ── Place libre ──────────────────────────────────────────────────────────────────────────
export const ppAt = (it, x, y) => it.points.map(([px, py]) => [px - it.x + x, py - it.y + y]);
const ppSquare = (it) =>
  it.points.length === 4 &&
  it.points.every((a, i) => {
    const b = it.points[(i + 1) % 4];
    return Math.abs(a[0] - b[0]) < 1e-6 || Math.abs(a[1] - b[1]) < 1e-6;
  });
// La pièce, posée en (x, y), laisse-t-elle une cloison avec toutes les autres ?
export function ppFree(items, it, x, y) {
  const gap = SP_WALL - 0.02;
  let pts = null;
  return !items.some((o) => {
    if (o.r.id === it.r.id) return false;
    if (
      Math.min(x + it.w, o.x + o.w) - Math.max(x, o.x) <= -gap ||
      Math.min(y + it.h, o.y + o.h) - Math.max(y, o.y) <= -gap
    )
      return false;
    if (ppSquare(it) && ppSquare(o)) return true;
    pts = pts || ppAt(it, x, y);
    return spClash(o.points, pts, gap) > 0;
  });
}
// Place libre la plus proche de (x, y), de préférence collée à une voisine ou alignée sur elle.
// pull : distance (m) que l'on accepte de parcourir pour se coller.
export function ppNear(items, it, x, y, pull = 0.35) {
  const mine = spFaces(it.points, it.x, it.y),
    xs = new Set([ppRound(x)]),
    ys = new Set([ppRound(y)]);
  for (const o of items) {
    if (o.r.id === it.r.id) continue;
    for (const v of [o.x - it.w - SP_WALL, o.x + o.w + SP_WALL, o.x, o.x + o.w - it.w])
      xs.add(ppRound(v));
    for (const v of [o.y - it.h - SP_WALL, o.y + o.h + SP_WALL, o.y, o.y + o.h - it.h])
      ys.add(ppRound(v));
    // Creux d'une pièce en L : mur contre mur, même loin du bord extérieur.
    if (ppSquare(it) && ppSquare(o)) continue;
    for (const a of spFaces(o.points, 0, 0))
      for (const b of mine)
        if (a.axis === b.axis && a.side === -b.side)
          (a.axis ? ys : xs).add(ppRound(a.at + a.side * SP_WALL - b.at));
  }
  const spots = [];
  for (const cx of xs)
    for (const cy of ys)
      spots.push({
        x: cx,
        y: cy,
        cost: Math.hypot(cx - x, cy - y) + ((cx === ppRound(x)) + (cy === ppRound(y))) * pull,
      });
  spots.sort((a, b) => a.cost - b.cost);
  const best = spots.find((s) => ppFree(items, it, s.x, s.y));
  return best ? { x: best.x, y: best.y } : { x: it.x, y: it.y };
}

// ── Murs bleus ───────────────────────────────────────────────────────────────────────────
// Mur i d'une pièce posée : axe (1 = horizontal), place, étendue, côté extérieur. null si le
// mur est en biais.
function ppWall(it, i) {
  const a = it.points[i],
    b = it.points[(i + 1) % it.points.length];
  if (!a || !b) return null;
  const axis = Math.abs(b[1] - a[1]) < 1e-6 ? 1 : Math.abs(b[0] - a[0]) < 1e-6 ? 0 : -1;
  if (axis < 0) return null;
  const n = sdWall(it, i).n;
  return {
    axis,
    at: a[axis],
    from: Math.min(a[1 - axis], b[1 - axis]),
    to: Math.max(a[1 - axis], b[1 - axis]),
    side: -Math.sign(n[axis]),
  };
}
// Bouts d'un mur sans pièce derrière.
function ppOpenParts(items, it, i) {
  const w = ppWall(it, i),
    out = [];
  if (!w) return out;
  const len = w.to - w.from,
    d = w.at + w.side * 0.35;
  let run = null;
  for (let t = 0; t <= len + 0.1; t += 0.1) {
    const c = w.from + t + 0.05,
      ok = t < len - 0.05 && !items.some((o) => spInside(w.axis ? [c, d] : [d, c], o.points));
    if (ok && run === null) run = t;
    if (!ok && run !== null) {
      if (Math.min(t, len) - run >= PP_MIN) out.push([w.from + run, w.from + Math.min(t, len)]);
      run = null;
    }
  }
  return out;
}
function ppParts(items) {
  return items.flatMap((it) =>
    it.points.flatMap((_, i) =>
      ppOpenParts(items, it, i).map(([from, to]) => {
        const w = ppWall(it, i);
        return {
          rid: it.r.id,
          i,
          axis: w.axis,
          side: w.side,
          p: w.axis ? [from, w.at, to, w.at] : [w.at, from, w.at, to],
        };
      }),
    ),
  );
}
export const ppChosen = (items) => {
  const it = sitePlan.wall && items.find((x) => x.r.id === sitePlan.wall.rid);
  return it && ppOpenParts(items, it, sitePlan.wall.i).length ? it : null;
};
export function ppWallsSvg(items) {
  return ppParts(items)
    .map((s) => {
      const on = sitePlan.wall?.rid === s.rid && sitePlan.wall.i === s.i,
        // Au milieu du mur dessiné, sur un liseré clair : lisible sur le gris.
        out = s.side * 0.12,
        [x1, y1, x2, y2] = s.p.map((v, k) => spNum(k % 2 === s.axis ? v + out : v)),
        line = (cls) =>
          `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" vector-effect="non-scaling-stroke"/>`;
      return on
        ? line('pp-wall is-on')
        : line('pp-halo') + line('pp-wall' + (sitePlan.wall ? ' is-off' : ''));
    })
    .join('');
}
// Mur bleu sous le doigt : 34 px autour, moins à l'intérieur d'une pièce étroite. px = mètres
// par pixel.
export function ppWallAt(items, pt, px) {
  let best = null;
  for (const s of ppParts(items)) {
    const [x1, y1, x2, y2] = s.p,
      it = items.find((x) => x.r.id === s.rid),
      d = Math.hypot(pt.x - sdClamp(pt.x, x1, x2), pt.y - sdClamp(pt.y, y1, y2)) / px,
      max = spInside([pt.x, pt.y], it.points) ? Math.min(18, (s.axis ? it.h : it.w) / px / 2) : 34;
    if (d <= max && (!best || d < best.d)) best = { d, rid: s.rid, i: s.i };
  }
  return best && { rid: best.rid, i: best.i };
}

// ── Pose ─────────────────────────────────────────────────────────────────────────────────
// Quarts de tour pour que la porte de la pièce regarde le mur choisi. Plusieurs portes : celle
// dont la largeur ressemble le plus à une porte de ce mur restée seule ; à égalité, celle qui
// donne la même profondeur que la pièce d'à côté ; sinon la première.
function ppRot(items, it, host, i) {
  const wall = sdWall(host, i),
    paired = new Set(sdPairs(items).flatMap((p) => [p.a.o, p.b.o])),
    wanted = sdDoors([host]).filter((d) => d.i === i && !paired.has(d.o)),
    axis = ppWall(host, i).axis,
    size = (x) => (axis ? x.h : x.w),
    beside = items.filter((o) => {
      const on = sitePlan.host.get(o.r.id);
      return on?.rid === host.r.id && on.i === i;
    }),
    turns = [];
  spOpeningGeo(it, it.points)
    .filter((g) => g.kind === 'door')
    .forEach((g, k) => {
      for (let rot = 0; rot < 4; rot++) {
        const t = ppTurned(it, rot, false),
          n = sdWall(t, g.i).n;
        if (Math.abs(n[0] + wall.n[0]) + Math.abs(n[1] + wall.n[1]) > 0.02) continue;
        turns.push({
          rot,
          k,
          gap: ppRound(Math.min(1, ...wanted.map((d) => Math.abs(d.w - g.w)))),
          deep: beside.some((o) => Math.abs(size(o) - size(t)) < 0.15) ? 0 : 1,
        });
      }
    });
  turns.sort((a, b) => a.gap - b.gap || a.deep - b.deep || a.k - b.k);
  return turns.length ? turns[0].rot : 0;
}
export const ppTurned = (it, rot, flip) => ({
  ...it,
  ...C.turnedFootprint(it.fp, rot, flip),
  x: 0,
  y: 0,
  rot,
  flip,
});
// Première place libre le long du mur, de gauche à droite ou de haut en bas. Si rien ne tient à
// partir du début du mur, la pièce peut dépasser de l'autre côté.
export function ppAlong(items, it, host, i) {
  const w = ppWall(host, i);
  if (!w) return null;
  const deep = w.axis ? it.h : it.w,
    long = w.axis ? it.w : it.h,
    d = w.side > 0 ? w.at + SP_WALL : w.at - SP_WALL - deep,
    edges = items
      .filter((o) => o.r.id !== it.r.id)
      .flatMap((o) => o.points.map((p) => p[1 - w.axis])),
    starts = [w.from, ...edges.map((e) => e + SP_WALL)]
      .filter((t) => t > w.from - 1e-6)
      .sort((a, b) => a - b),
    ends = [w.to, ...edges.map((e) => e - SP_WALL)]
      .map((e) => e - long)
      .sort((a, b) => Math.abs(a - w.from) - Math.abs(b - w.from));
  for (const t of [...starts, ...ends]) {
    if (t > w.to - PP_MIN || t + long < w.from + PP_MIN) continue;
    const x = ppRound(w.axis ? t : d),
      y = ppRound(w.axis ? d : t);
    if (ppFree(items, it, x, y)) return { x, y };
  }
  return null;
}
export function ppAdd(f, rid) {
  const items = ppAround(f),
    it = C.planLayout(f).find((x) => x.r.id === rid);
  if (!it || it.placed) return;
  if (!items.length) {
    spPlace(f, rid, { x: 0, y: 0, rot: 0, flip: false });
    return ppAfter(f);
  }
  const host = ppChosen(items);
  if (!host) {
    if (ppParts(items).length) return spNote('Touchez d’abord un mur bleu du plan.');
    // Aucun mur droit libre (pièce ronde, murs en biais) : à côté du reste.
    const bb = spBounds(items),
      t = ppTurned(it, 0, false);
    spPlace(f, rid, { ...ppNear(items, t, bb.x + bb.w + SP_WALL, bb.y), rot: 0, flip: false });
    return ppAfter(f);
  }
  const { i } = sitePlan.wall,
    turned = ppTurned(it, ppRot(items, it, host, i), false),
    spot = ppAlong(items, turned, host, i);
  if (!spot) return spNote('Plus de place sur ce mur : touchez un autre mur bleu.');
  const keep = { ...sitePlan.wall };
  if (!spPlace(f, rid, { ...spot, rot: turned.rot, flip: false })) return;
  sitePlan.host.set(rid, keep);
  ppAfter(f);
}
// Après une pose : tout le plan reste visible, sauf si l'utilisateur a choisi son cadrage.
function ppAfter(f) {
  if (!ppChosen(ppAround(f))) sitePlan.wall = null;
  sitePlan.sel = null;
  if (!sitePlan.userView) spFit(f);
  renderSitePlan();
}
// L'escalier sert de repère aux autres étages : il reste posé tant que l'un d'eux a un plan.
const ppAnchor = (f, r) =>
  C.stairLinks(ctx().b).some(
    (s) => s.home === f && s.r === r && s.floors.some((g) => g.rooms.some((x) => x.plan)),
  );
export function ppRemove(f, rid) {
  const r = f.rooms.find((x) => x.id === rid);
  if (!r?.plan) return;
  if (ppAnchor(f, r))
    return spNote('Cet escalier aligne les autres étages : faites-le glisser plutôt.');
  if (ppChange(() => delete r.plan)) ppAfter(f);
}
export function ppRestart(f) {
  const done = ppChange(() => {
    for (const r of f.rooms) if (!ppAnchor(f, r)) delete r.plan;
    delete f.marks;
    sitePlan.wall = null;
    sitePlan.selMark = null;
  });
  if (!done) return;
  sitePlan.userView = false;
  ppAfter(f);
}

// ── Annuler ──────────────────────────────────────────────────────────────────────────────
// Photo des places du bâtiment (un escalier déplacé emmène les autres étages), des portes et des
// départs de sinistre, avant chaque geste.
function ppSnap() {
  return {
    wall: sitePlan.wall,
    host: new Map(sitePlan.host),
    floors: ctx().b.floors.map((g) => ({
      id: g.id,
      plans: new Map(g.rooms.map((r) => [r.id, r.plan ? { ...r.plan } : null])),
      marks: g.marks ? C.copy(g.marks) : null,
      places: sdPlaces(g),
    })),
  };
}
export function ppChange(fn) {
  const past = sitePlan.past;
  past.push(ppSnap());
  if (past.length > PP_PAST) past.shift();
  const done = mutate(fn, sdRefresh);
  if (!done) past.pop();
  return done;
}
export function ppUndo(f) {
  const s = sitePlan.past.at(-1);
  if (!s) return;
  const done = mutate(() => {
    for (const v of s.floors) {
      const g = ctx().b.floors.find((x) => x.id === v.id);
      if (!g) continue;
      for (const r of g.rooms) {
        if (!v.plans.has(r.id)) continue;
        const plan = v.plans.get(r.id);
        if (plan) r.plan = plan;
        else delete r.plan;
      }
      if (v.marks) g.marks = v.marks;
      else delete g.marks;
      sdRestore(g, v.places);
    }
    sitePlan.past.pop();
    sitePlan.selMark = null;
    sitePlan.op = null;
  }, sdRefresh);
  if (!done) return;
  sitePlan.host = s.host;
  sitePlan.wall = s.wall;
  ppAfter(f);
}
// Une porte déplacée depuis à la main n'est plus reprise par « Annuler ».
export function ppForgetDoors(ids) {
  for (const s of sitePlan.past)
    for (const v of s.floors) v.places = v.places.filter((p) => !ids.includes(p.oid));
}

// ── Liste des pièces à poser et consigne ─────────────────────────────────────────────────
export function ppTray(f, waiting) {
  if (!waiting.length) return '';
  const names = f.rooms.map((r) => r.name || 'Pièce'),
    ready = !ppItems(f).length || sitePlan.wall;
  return (
    '<div class="pp-tray' +
    (ready ? '' : ' is-wait') +
    '" role="group" aria-label="Pièces à poser">' +
    waiting
      .map(({ r, fp }) => {
        const name = r.name || 'Pièce',
          m = fp.measured && names.filter((n) => n === name).length > 1 ? C.measure(r) : null;
        return (
          '<button type="button" class="cursor-interaction" data-pp-add="' +
          esc(r.id) +
          '">' +
          esc(name) +
          (m && Number.isFinite(m.area) ? '<small>' + fmt(m.area) + ' m²</small>' : '') +
          '</button>'
        );
      })
      .join('') +
    '</div>'
  );
}
export function ppHint(items) {
  if (!items.length)
    return ['Touchez la première pièce, en bas', 'Le plus simple est de commencer par le couloir.'];
  const host = ppChosen(items);
  if (!host)
    return ppParts(items).length
      ? ['Touchez un mur bleu', 'Celui où sont les prochaines pièces.']
      : ['Touchez la pièce suivante', 'Elle se pose à côté des autres.'];
  return [
    'Touchez les pièces le long de ce mur, ' +
      (ppWall(host, sitePlan.wall.i).axis ? 'de gauche à droite' : 'de haut en bas'),
    'Pour changer de côté, touchez un autre mur bleu.',
  ];
}
