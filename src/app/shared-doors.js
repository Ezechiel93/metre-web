/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// 0.65.0 (AvG 22/12) : une porte entre deux pièces = une seule porte sur le plan d'ensemble.
// Chaque pièce garde sa propre ouverture (chaque face est déduite de son mur), mais les deux
// sont reconnues, mises face à face et déplacées ensemble. Le plan ne change jamais une mesure
// (largeur, hauteur) : seulement la place le long du mur.
//   o.offset absent   : porte jamais placée (dessinée au milieu de son mur) ;
//   o.auto === true   : place trouvée par l'appli, elle peut encore la changer ;
//   o.offset sans auto : place choisie par l'utilisateur, elle sert de référence.

import { C, esc, fmt } from './base.js';
import { editingOpening } from './state.js';
import { mutate } from './navigation.js';
import { render, resetOpening } from './room.js';
import { spOpeningGeo } from './site-plan-geometry.js';
import { renderSitePlan, sitePlan, spNote, spOpFind, spOpTwin, spWallIndex } from './site-plan.js';
import { ppItems } from './plan-pose.js';
import { omRound, omStart } from './opening-move.js';

// Deux murs se font face si l'épaisseur entre eux ne dépasse pas SD_GAP (mètres).
const SD_GAP = 0.3;
// Portes placées à la main des deux côtés : reconnues comme la même jusqu'à cet écart.
const SD_REACH = 1;
export const SD_WIDTHS = [0.63, 0.73, 0.83, 0.93];
const sdFloats = (o) => !Number.isFinite(o.offset) || o.auto === true;
const sdSloped = (it, i) => C.wallProfile(it.r, C.wallKey(i)).sloped;
export const sdClamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Mur i d'une pièce : origine, direction u, normale n vers l'intérieur, longueur.
export function sdWall(it, i) {
  const pts = it.points,
    a = pts[i],
    b = pts[(i + 1) % pts.length],
    len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
    u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  let area = 0;
  pts.forEach((p, k) => {
    const q = pts[(k + 1) % pts.length];
    area += p[0] * q[1] - q[0] * p[1];
  });
  const s = area > 0 ? 1 : -1;
  return { a, u, n: [-u[1] * s, u[0] * s], len };
}
// Portion commune de deux murs qui se font face, en mètres le long du mur A ; toB / toA passent
// d'une position le long d'un mur à la position en face.
function sdFacing(itA, i, itB, j) {
  const A = sdWall(itA, i),
    B = sdWall(itB, j);
  if (A.n[0] * B.n[0] + A.n[1] * B.n[1] > -0.98) return null;
  const dx = B.a[0] - A.a[0],
    dy = B.a[1] - A.a[1],
    gap = -(dx * A.n[0] + dy * A.n[1]);
  if (gap < -0.15 || gap > SD_GAP) return null;
  const t0 = dx * A.u[0] + dy * A.u[1],
    dir = A.u[0] * B.u[0] + A.u[1] * B.u[1] > 0 ? 1 : -1,
    end = t0 + dir * B.len,
    lo = Math.max(0, Math.min(t0, end)),
    hi = Math.min(A.len, Math.max(t0, end));
  if (hi - lo < 0.4) return null;
  return { lo, hi, gap, A, B, toB: (t) => (t - t0) * dir, toA: (t) => t0 + dir * t };
}
// Positions possibles du centre, le long de A, pour que les deux portes tiennent dans leur mur.
function sdRange(face, wa, wb) {
  const e1 = face.toA(wb / 2),
    e2 = face.toA(face.B.len - wb / 2),
    lo = Math.max(wa / 2, Math.min(e1, e2)),
    hi = Math.min(face.A.len - wa / 2, Math.max(e1, e2));
  return hi >= lo - 1e-9 ? [lo, Math.max(lo, hi)] : null;
}
export function sdDoors(items) {
  const out = [];
  for (const it of items) {
    if (!it.fp.measured || it.r.shape === 'stair') continue;
    for (const g of spOpeningGeo(it, it.points))
      if (g.kind === 'door' && (g.o.qty || 1) === 1) out.push({ it, o: g.o, i: g.i, w: g.w, g });
  }
  return out;
}
// Portes communes déjà face à face (centres à moins de 35 cm) : [{ a, b, gap }], chaque porte
// dans une seule paire.
export function sdPairs(items) {
  const doors = sdDoors(items),
    found = [],
    used = new Set(),
    mid = (g) => [(g.p0[0] + g.p1[0]) / 2, (g.p0[1] + g.p1[1]) / 2];
  for (let x = 0; x < doors.length; x++)
    for (let y = x + 1; y < doors.length; y++) {
      const a = doors[x],
        b = doors[y];
      if (a.it.r === b.it.r) continue;
      if (a.g.n[0] * b.g.n[0] + a.g.n[1] * b.g.n[1] > -0.9) continue;
      const p = mid(a.g),
        q = mid(b.g),
        d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < 0.35)
        // À place voisine, la largeur la plus ressemblante l'emporte (deux portes proches ou une
        // porte saisie deux fois sur le même mur).
        found.push({
          a,
          b,
          d,
          cost: d + Math.abs(a.w - b.w) * 0.6,
          gap: (p[0] - q[0]) * a.g.n[0] + (p[1] - q[1]) * a.g.n[1],
        });
    }
  return found
    .sort((p, q) => p.cost - q.cost)
    .filter((p) => {
      if (used.has(p.a.o) || used.has(p.b.o)) return false;
      used.add(p.a.o).add(p.b.o);
      return true;
    });
}
// Dessin : la première porte d'une paire porte le cadre (à travers toute la cloison), l'autre
// n'est pas redessinée.
export function sdDrawn(items) {
  const frame = new Map(),
    skip = new Set();
  for (const p of sdPairs(items)) {
    const [main, other] = p.a.w >= p.b.w ? [p.a, p.b] : [p.b, p.a];
    frame.set(main.o, Math.max(0.1, p.gap));
    skip.add(other.o);
  }
  return { frame, skip };
}
// Pièce voisine en face d'une porte (portion de mur commune assez longue pour elle).
export function sdNeighbour(items, it, o) {
  const g = spOpeningGeo(it, it.points).find((x) => x.o === o);
  if (!g || g.kind !== 'door' || (o.qty || 1) > 1) return null;
  const c = g.start + g.w / 2;
  let best = null;
  for (const other of items) {
    if (other.r === it.r || !other.fp.measured || ['circle', 'stair'].includes(other.r.shape))
      continue;
    other.points.forEach((_, j) => {
      const face = sdFacing(it, g.i, other, j),
        range = face && sdRange(face, g.w, g.w);
      if (!range || c < range[0] - 0.02 || c > range[1] + 0.02) return;
      if (!best || Math.abs(face.gap) < Math.abs(best.face.gap))
        best = { it: other, j, face, c: sdClamp(c, range[0], range[1]) };
    });
  }
  return best;
}
// Remet les portes face à face. only : seulement les paires de cette pièce ; floatOnly : ne
// touche pas aux portes placées à la main. Renvoie le nombre de portes communes et déplacées.
export function sdJoin(f, { only = null, floatOnly = false } = {}) {
  const items = C.planLayout(f).filter((x) => x.placed),
    doors = sdDoors(items),
    // Une seule pièce posée : les portes déjà en face d'une autre pièce restent où elles sont.
    kept = new Set(only ? sdPairs(items).flatMap((p) => [p.a.o, p.b.o]) : []),
    cands = [];
  for (let x = 0; x < doors.length; x++)
    for (let y = x + 1; y < doors.length; y++) {
      const a = doors[x],
        b = doors[y];
      if (a.it.r === b.it.r || kept.has(a.o) || kept.has(b.o)) continue;
      if (only && a.it.r.id !== only && b.it.r.id !== only) continue;
      const face = sdFacing(a.it, a.i, b.it, b.i),
        range = face && sdRange(face, a.w, b.w);
      if (!range) continue;
      const ta = a.g.start + a.w / 2,
        tb = face.toA(b.g.start + b.w / 2),
        d = Math.abs(ta - tb),
        fa = sdFloats(a.o) && !sdSloped(a.it, a.i),
        fb = sdFloats(b.o) && !sdSloped(b.it, b.i),
        inside = (t) => t > face.lo - 0.1 && t < face.hi + 0.1;
      if ((!fa && !inside(ta)) || (!fb && !inside(tb))) continue;
      if (!fa && !fb && (d > SD_REACH || (floatOnly && d > 0.03))) continue;
      if (sdSloped(a.it, a.i) && sdSloped(b.it, b.i) && d > 0.03) continue;
      cands.push({
        a,
        b,
        face,
        range,
        ta,
        tb,
        d,
        fa,
        fb,
        // Déjà en face, puis placées à la main et proches, puis la largeur la plus ressemblante.
        cost: d <= 0.03 ? -1 : !fa && !fb ? d : 2 + Math.abs(a.w - b.w) * 5 + d * 0.05,
      });
    }
  cands.sort((p, q) => p.cost - q.cost);
  const used = new Set(),
    settled = new Set(doors.filter((x) => !sdFloats(x.o) || kept.has(x.o)).map((x) => x.o));
  let joined = 0,
    moved = 0;
  const busy = (door, face, side) =>
    spOpeningGeo(door.it, door.it.points)
      .filter((g) => g.i === door.i && g.o !== door.o && (g.kind !== 'door' || settled.has(g.o)))
      .map((g) => {
        const s = [g.start, g.start + g.w];
        return side ? s.map(face.toA).sort((x, y) => x - y) : s;
      });
  for (const p of cands) {
    if (used.has(p.a.o) || used.has(p.b.o)) continue;
    const { a, b, face } = p;
    if (p.d > 0.03) {
      let t;
      if (!p.fa || !p.fb) {
        // Une place choisie à la main fait foi ; deux : celle du mur le plus court.
        const fromA =
          !p.fa && !p.fb
            ? sdSloped(a.it, a.i) || (!sdSloped(b.it, b.i) && face.A.len <= face.B.len)
            : !p.fa;
        t = sdClamp(fromA ? p.ta : p.tb, p.range[0], p.range[1]);
        sdPut(fromA ? b : a, fromA ? face.toB(t) : t);
      } else {
        const lo = Math.max(p.range[0], face.lo),
          hi = Math.min(p.range[1], face.hi),
          want = sdClamp((face.lo + face.hi) / 2, p.range[0], p.range[1]),
          half = Math.max(a.w, b.w) / 2 + 0.05,
          blocks = [...busy(a, face, false), ...busy(b, face, true)],
          free = [want, ...blocks.flatMap(([s, e]) => [s - half, e + half])]
            .filter(
              (v) =>
                v >= Math.min(lo, want) - 1e-9 &&
                v <= Math.max(hi, want) + 1e-9 &&
                blocks.every(([s, e]) => v + half <= s + 0.051 || v - half >= e - 0.051),
            )
            .sort((x, y) => Math.abs(x - want) - Math.abs(y - want));
        if (!free.length) continue;
        t = free[0];
        sdPut(a, t);
        sdPut(b, face.toB(t));
      }
      moved++;
    }
    used.add(a.o).add(b.o);
    settled.add(a.o).add(b.o);
    joined++;
  }
  for (const it of items) sdSpread(it, settled);
  return { joined, moved };
}
// 0.82.0 : les portes jamais placées sont toutes dessinées au milieu de leur mur (un couloir en a
// souvent trois ou quatre). Celle qui tombe sur une porte déjà en place va à côté, au lieu de
// faire croire à une porte saisie deux fois.
function sdSpread(it, settled) {
  for (const x of sdDoors([it])) {
    if (settled.has(x.o) || !sdFloats(x.o)) continue;
    const busy = spOpeningGeo(it, it.points)
        .filter((g) => g.i === x.i && g.o !== x.o && (g.kind !== 'door' || settled.has(g.o)))
        .map((g) => [g.start, g.start + g.w]),
      len = sdWall(it, x.i).len,
      free = (s) => busy.every(([a, z]) => s + x.w <= a + 1e-6 || s >= z - 1e-6);
    if (!busy.length || free(x.g.start)) continue;
    const spot = busy
      .flatMap(([a, z]) => [a - 0.1 - x.w, z + 0.1])
      .filter((s) => s >= 0 && s + x.w <= len && free(s))
      .sort((a, b) => Math.abs(a - x.g.start) - Math.abs(b - x.g.start))[0];
    if (spot === undefined) continue;
    sdPut(x, spot + x.w / 2);
    settled.add(x.o);
  }
}
// Place trouvée par l'appli : centre t le long du mur, au centimètre.
function sdPut(door, t) {
  const len = sdWall(door.it, door.i).len;
  door.o.offset = omRound(sdClamp(t - door.w / 2, 0, len - door.w));
  door.o.auto = true;
}
// La porte d'en face suit celle qui vient d'être déplacée (twin = résultat de spOpTwin avant).
export function sdFollow(it, o, twin) {
  delete o.auto;
  if (!twin) return false;
  const near = sdNeighbourWall(it, o, twin);
  if (!near) return false;
  twin.o.wall = C.wallKey(near.j);
  twin.o.offset = omRound(sdClamp(near.t - twin.o.width / 2, 0, near.len - twin.o.width));
  delete twin.o.auto;
  return true;
}
function sdNeighbourWall(it, o, twin) {
  const g = spOpeningGeo(it, it.points).find((x) => x.o === o);
  if (!g) return null;
  let best = null;
  twin.it.points.forEach((_, j) => {
    const face = sdFacing(it, g.i, twin.it, j);
    if (!face || twin.o.width > face.B.len) return;
    const c = g.start + g.w / 2;
    if (c < face.lo - 0.1 || c > face.hi + 0.1) return;
    if (!best || Math.abs(face.gap) < best.gap)
      best = { j, t: face.toB(c), len: face.B.len, gap: Math.abs(face.gap) };
  });
  return best;
}
// Aimant pendant le glissement : porte voisine encore seule, presque en face.
export function sdSnap(items, it, o, target, tol) {
  const paired = new Set(sdPairs(items).flatMap((p) => [p.a.o, p.b.o]));
  let best = null;
  for (const m of sdDoors(items)) {
    if (m.it.r === it.r || paired.has(m.o)) continue;
    const face = sdFacing(it, target.i, m.it, m.i);
    if (!face) continue;
    const t = face.toA(m.g.start + m.w / 2),
      d = Math.abs(t - target.start - o.width / 2);
    if (t < o.width / 2 - 0.01 || t > face.A.len - o.width / 2 + 0.01) continue;
    if (d < tol && (!best || d < best.d)) best = { d, start: omRound(t - o.width / 2), it: m.it };
  }
  return best;
}
// Le mur le plus proche du doigt, dans toutes les pièces de l'étage (50 cm au plus).
function sdWallAt(items, pt) {
  let best = null;
  for (const it of items) {
    if (!it.fp.measured || ['circle', 'stair'].includes(it.r.shape)) continue;
    it.points.forEach((_, i) => {
      const w = sdWall(it, i),
        dx = pt.x - w.a[0],
        dy = pt.y - w.a[1],
        t = sdClamp(dx * w.u[0] + dy * w.u[1], 0, w.len),
        d = Math.hypot(dx - t * w.u[0], dy - t * w.u[1]);
      if (d < 0.5 && (!best || d < best.d)) best = { d, it, i, t, len: w.len };
    });
  }
  return best;
}
// Ajout refusé si la pièce, jusque-là correcte, ne l'est plus (porte trop haute ou trop large).
function sdAdd(r, o) {
  const ok = (x) => {
      const m = C.measure(x);
      return !m.error && m.valid;
    },
    was = ok(r);
  if (r.openings.length >= 200) throw Error('Cette pièce contient déjà 200 ouvertures.');
  r.openings.push(o);
  if (was && !ok(r)) {
    r.openings.pop();
    throw Error('La porte ne tient pas sur ce mur de « ' + (r.name || 'Pièce') + ' ».');
  }
}
// La même porte, vue de la pièce d'en face.
export function sdOtherSide(items, it, o) {
  const n = sdNeighbour(items, it, o);
  if (!n) return null;
  const other = {
    id: C.uid(),
    wall: C.wallKey(n.j),
    type: o.type,
    width: o.width,
    height: o.height,
    bottom: o.bottom,
    qty: 1,
    offset: omRound(sdClamp(n.face.toB(n.c) - o.width / 2, 0, n.face.B.len - o.width)),
  };
  sdAdd(n.it.r, other);
  return { it: n.it, o: other };
}
export function sdRefresh() {
  render();
  renderSitePlan();
}
// Bouton « Porte » puis un mur touché : la porte est créée des deux côtés d'un coup.
export function sdCreate(f, pt) {
  const items = ppItems(f),
    at = sdWallAt(items, pt);
  if (!at) {
    spNote('Aucun mur à cet endroit : touchez « Porte », puis un mur du plan.');
    return;
  }
  const width = [0.83, 0.73, 0.63].find((w) => w < at.len);
  if (!width) {
    spNote('Ce mur est trop court pour une porte.');
    return;
  }
  // Sur une cloison commune : la porte est gardée là où elle tient des deux côtés.
  let t = at.t;
  for (const other of items) {
    if (other.r === at.it.r || !other.fp.measured || ['circle', 'stair'].includes(other.r.shape))
      continue;
    const range = other.points
      .map((_, j) => sdFacing(at.it, at.i, other, j))
      .filter((face) => face && t >= face.lo && t <= face.hi)
      .map((face) => sdRange(face, width, width))
      .find(Boolean);
    if (range) {
      t = sdClamp(t, range[0], range[1]);
      break;
    }
  }
  const done = mutate(() => {
    const o = {
      id: C.uid(),
      wall: C.wallKey(at.i),
      type: 'Porte',
      width,
      height: 2.04,
      bottom: 0,
      qty: 1,
      offset: omRound(sdClamp(t - width / 2, 0, at.len - width)),
    };
    sdAdd(at.it.r, o);
    const other = sdOtherSide(items, at.it, o);
    sitePlan.sel = null;
    sitePlan.selMark = null;
    sitePlan.op = {
      rid: at.it.r.id,
      oid: o.id,
      fresh: true,
      before: {
        wall: o.wall,
        offset: o.offset,
        twin: other
          ? { rid: other.it.r.id, oid: other.o.id, wall: other.o.wall, offset: other.o.offset }
          : null,
      },
    };
  }, sdRefresh);
  if (!done) spNote('La porte ne tient pas sur ce mur : vérifiez sa longueur et sa hauteur.');
}
// Largeur choisie juste après la pose : les deux faces changent, le centre ne bouge pas.
export function sdWidth(f, sel, width) {
  const items = C.planLayout(f),
    found = spOpFind(f, sel);
  if (!found) return;
  const twin = spOpTwin(items, found.it, found.o);
  const done = mutate(() => {
    for (const x of [found, twin].filter(Boolean)) {
      const len = sdWall(x.it, spWallIndex(x.o)).len;
      if (!(width < len)) throw Error('Ce mur est trop court pour cette largeur.');
      const c = omStart(x.o, len) + x.o.width / 2;
      x.o.width = width;
      x.o.offset = omRound(sdClamp(c - width / 2, 0, len - width));
    }
  }, sdRefresh);
  if (!done) spNote('Ce mur est trop court pour cette largeur.');
}
export function sdUndoCreate(f, sel) {
  mutate(() => {
    for (const x of [sel, sel.before.twin].filter(Boolean)) {
      const r = f.rooms.find((y) => y.id === x.rid);
      if (r) r.openings = r.openings.filter((y) => y.id !== x.oid);
    }
    sitePlan.op = null;
  }, sdRefresh);
}
// Places des portes d'un étage, pour « Annuler » après « Recoller ».
export const sdPlaces = (f) =>
  f.rooms.flatMap((r) =>
    (r.openings || []).map((o) => ({
      rid: r.id,
      oid: o.id,
      wall: o.wall,
      offset: o.offset,
      auto: o.auto,
    })),
  );
export function sdRestore(f, places) {
  for (const p of places || []) {
    const o = f.rooms.find((r) => r.id === p.rid)?.openings.find((x) => x.id === p.oid);
    // Mur changé depuis : l'utilisateur a repris la main, on n'y touche pas.
    if (!o || o.wall !== p.wall) continue;
    for (const k of ['offset', 'auto'])
      if (p[k] === undefined) delete o[k];
      else o[k] = p[k];
  }
}

// ── 0.66.0 (AvG 22/12) : même porte saisie deux fois dans la même pièce ─────────────────────
// Deux portes du même mur qui se recouvrent de plus de la moitié : impossible en vrai, donc
// comptées comme une seule sur l'image. Gardée : celle qui répond à la porte de la pièce d'en
// face, sinon celle placée à la main. Rien n'est effacé sans un toucher : « Garder … » corrige
// le relevé (déduction du mur comprise), « Ce sont deux portes » les met côte à côte.
// sure = false : aucune des deux n'a jamais été placée (toutes deux dessinées au milieu du mur
// par défaut), il peut y avoir deux vraies portes : question posée, mais les deux sont gardées.
export function sdDoubles(items) {
  const out = [],
    paired = new Set(sdPairs(items).flatMap((p) => [p.a.o, p.b.o])),
    dropped = new Set(),
    rank = (g) => (paired.has(g.o) ? 2 : 0) + (sdFloats(g.o) ? 0 : 1);
  for (const it of items) {
    const doors = spOpeningGeo(it, it.points).filter(
      (g) => g.kind === 'door' && (g.o.qty || 1) === 1,
    );
    doors.forEach((x, i) => {
      for (const y of doors.slice(i + 1)) {
        if (x.i !== y.i || dropped.has(x.o) || dropped.has(y.o)) continue;
        const common = Math.min(x.start + x.w, y.start + y.w) - Math.max(x.start, y.start);
        if (common <= Math.min(x.w, y.w) / 2) continue;
        const [keep, drop] = rank(y) > rank(x) ? [y, x] : [x, y];
        dropped.add(drop.o);
        // Une porte jamais placée est au milieu par défaut : elle ne prouve rien (0.82.0).
        const sure = rank(keep) > 0 && [keep, drop].every((g) => Number.isFinite(g.o.offset));
        out.push({ it, wall: x.i, keep: keep.o, drop: drop.o, sure });
      }
    });
  }
  return out;
}
// Étage sans les doublons sûrs, pour l'image (le relevé n'est pas modifié).
export function sdWithoutDoubles(items) {
  const drop = new Set(
    sdDoubles(items)
      .filter((d) => d.sure)
      .map((d) => d.drop),
  );
  if (!drop.size) return items;
  return items.map((it) =>
    (it.r.openings || []).some((o) => drop.has(o))
      ? { ...it, r: { ...it.r, openings: it.r.openings.filter((o) => !drop.has(o)) } }
      : it,
  );
}
// Question et boutons (plan d'ensemble et aperçu du plan coté).
export function sdDoubleHtml(d) {
  const size = (o) => fmt(o.width) + ' × ' + (Number.isFinite(o.height) ? fmt(o.height) : '—'),
    same = size(d.keep) === size(d.drop),
    btn = (attrs, label, cls = '') =>
      '<button type="button" class="' +
      cls +
      'cursor-interaction" ' +
      attrs +
      '>' +
      label +
      '</button>',
    keep = (k, o, label, cls) =>
      btn(
        'data-sd-room="' +
          esc(d.it.r.id) +
          '" data-sd-keep="' +
          esc(k.id) +
          '" data-sd-drop="' +
          esc(o.id) +
          '"',
        label,
        cls,
      );
  return (
    '<div class="sd-double"><p>⚠ ' +
    esc(d.it.r.name || 'Pièce') +
    ', mur ' +
    String.fromCharCode(65 + d.wall) +
    ' : deux portes au même endroit (' +
    size(d.keep) +
    ' et ' +
    size(d.drop) +
    ' m). La même, saisie deux fois ?</p><div class="sd-choices">' +
    (same
      ? keep(d.keep, d.drop, 'Garder une seule porte', 'primary ')
      : keep(d.keep, d.drop, 'Garder ' + size(d.keep), 'primary ') +
        keep(d.drop, d.keep, 'Garder ' + size(d.drop))) +
    btn(
      'data-sd-room="' +
        esc(d.it.r.id) +
        '" data-sd-two="' +
        esc(d.drop.id) +
        '" data-sd-keep="' +
        esc(d.keep.id) +
        '"',
      'Ce sont deux portes',
    ) +
    '</div></div>'
  );
}
// Un des boutons ci-dessus ; vrai si le relevé a changé.
export function sdDoubleClick(f, data, refresh) {
  const it = C.planLayout(f).find((x) => x.r.id === data.sdRoom),
    find = (id) => it?.r.openings.find((o) => o.id === id),
    keep = find(data.sdKeep),
    other = find(data.sdDrop || data.sdTwo);
  if (!keep || !other) return false;
  return mutate(() => {
    if (data.sdDrop) {
      // La porte gardée prend la place choisie à la main si seule l'autre en avait une.
      if (sdFloats(keep) && !sdFloats(other)) {
        const len = sdWall(it, spWallIndex(keep)).len;
        keep.offset = omRound(
          sdClamp(other.offset + (other.width - keep.width) / 2, 0, len - keep.width),
        );
        delete keep.auto;
      }
      it.r.openings = it.r.openings.filter((o) => o !== other);
      if (editingOpening === other.id) resetOpening(true);
      return;
    }
    // Deux vraies portes : l'autre va à la place libre la plus proche sur le même mur.
    const geos = spOpeningGeo(it, it.points),
      g = geos.find((x) => x.o === keep),
      len = sdWall(it, g.i).len,
      busy = geos.filter((x) => x.i === g.i && x.o !== other).map((x) => [x.start, x.start + x.w]),
      spots = busy
        .flatMap(([s, e]) => [s - 0.1 - other.width, e + 0.1])
        .filter(
          (s) =>
            s >= 0 &&
            s + other.width <= len &&
            busy.every(([a, z]) => s + other.width <= a + 1e-6 || s >= z - 1e-6),
        )
        .sort((a, b) => Math.abs(a - g.start) - Math.abs(b - g.start));
    if (spots.length) {
      keep.offset = omRound(g.start);
      other.offset = omRound(spots[0]);
    } else {
      // Pas de place à côté : si elles sont seules sur le mur, les deux sont réparties.
      const rest = (len - keep.width - other.width) / 3;
      if (busy.length > 1 || rest < 0.03)
        throw Error('Ces deux portes ne tiennent pas côte à côte sur ce mur.');
      keep.offset = omRound(rest);
      other.offset = omRound(2 * rest + keep.width);
    }
    delete keep.auto;
    delete other.auto;
  }, refresh);
}
