/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// 0.62.0 (AvG 21/12) : « Plan coté (JPEG) » dans Exporter. Certaines plateformes demandent un
// plan d'ensemble coté en image légère (1 Mo au plus). Une image par étage dont le plan
// d'ensemble est utilisé, faite sur l'appareil (rien n'est envoyé), d'après le modèle d'AvG :
// bandeau titre, cotes extérieures par pièce, nom + m² + HSP + enfumage dans chaque pièce,
// départ du sinistre, tableau « Ouvertures / faces » (mur + largeur × hauteur, jamais de distance
// au coin), surface totale des sols relevés, légende, barre d'échelle (juste quelle que soit la
// taille de l'image). La mise en page suit le logement : portrait ou paysage, petite pièce = un
// numéro, tableau sous le plan quand il est long. Ces cotes n'existent QUE dans l'image :
// l'écran et le PDF restent épurés (AvG 19/12). Script classique, portée globale partagée.

import { C, esc, fmt, message, q, root } from './base.js';
import { ctx } from './state.js';
import { placeLabel } from './visit.js';
import { render } from './room.js';
import {
  SP_MARK,
  SP_WALL,
  spBounds,
  spExterior,
  spGrid,
  spInside,
  spIsWindow,
  spOpeningGeo,
  spOutside,
  spSmoke,
} from './site-plan-geometry.js';
import { sitePlanUsed } from './site-plan-draw.js';
import { spOpTwin } from './site-plan.js';
import {
  sdDoubleClick,
  sdDoubleHtml,
  sdDoubles,
  sdDrawn,
  sdWithoutDoubles,
} from './shared-doors.js';
import { fileSafe } from './photos.js';
import { rpDate } from './report.js';

const PC_MAX_BYTES = 950 * 1024;
const PC_INK = {
  navy: '#22324a',
  door: '#c8641e',
  win: '#2a7fbf',
  text: '#2b2f36',
  sub: '#5c6470',
  line: '#cfd5dc',
  stair: '#6a3fc9',
};
// Teintes claires d'enfumage (Aucun → Très fort), lisibles en noir et blanc.
const PC_SMOKE = ['#e4f1e7', '#f3ead3', '#f6dcc5', '#f4cdc6', '#dcd2cd'];
const PC_FONT = 'system-ui, "Segoe UI", Roboto, Arial, sans-serif';
const pcLen = (v) => fmt(v) + ' m';

// Repère d'une ouverture : PF = porte-fenêtre, F = fenêtre, P = porte (et passage, trappe…).
function pcPrefix(o) {
  if (/porte[- ]?fen/i.test(o.type || '')) return 'PF';
  return spIsWindow(o.type) ? 'F' : 'P';
}
// Tableau des ouvertures de l'étage : une porte commune à deux pièces = un seul repère, deux faces
// (a / b), avec une note si les fiches ne donnent pas la même largeur ou hauteur.
export function pcOpenings(items) {
  const count = { P: 0, F: 0, PF: 0 },
    done = new Set(),
    entries = [],
    tags = [];
  const roomName = (it) => it.r.name || 'Pièce',
    letter = (o) => String(o.wall || '').slice(4);
  for (const it of items) {
    if (!it.fp.measured) continue;
    const geos = spOpeningGeo(it, it.points);
    for (const o of it.r.openings || []) {
      if (done.has(o)) continue;
      const mine = geos.filter((g) => g.o === o);
      // Mur qu'on ne peut pas situer (pièce ronde, mur disparu ou trop court) : dans le tableau
      // quand même, sans repère sur le plan.
      const lost = !mine.length;
      const pre = pcPrefix(o),
        twin = !lost && pre === 'P' && (o.qty || 1) === 1 ? spOpTwin(items, it, o) : null;
      done.add(o);
      const ref = pre + ++count[pre],
        kind = pre === 'P' ? 'door' : 'window',
        qty = Math.max(1, Math.min(10, o.qty || 1)),
        dims = (x, y) =>
          Number.isFinite(y) && Math.abs(x - y) > 0.005 ? fmt(x) + ' / ' + fmt(y) : fmt(x),
        mid = (g) => [(g.p0[0] + g.p1[0]) / 2, (g.p0[1] + g.p1[1]) / 2];
      if (twin) {
        done.add(twin.o);
        const g2 = spOpeningGeo(twin.it, twin.it.points).find((g) => g.o === twin.o),
          p = mid(mine[0]),
          q2 = mid(g2),
          w = dims(o.width, twin.o.width),
          h = dims(o.height, twin.o.height),
          differs = w.includes('/') || h.includes('/');
        // Repère au milieu de la cloison, entre les deux faces.
        tags.push({
          ref,
          kind,
          g: mine[0],
          at: [(p[0] + q2[0]) / 2, (p[1] + q2[1]) / 2],
          twin: true,
          w: Math.max(mine[0].w, g2.w),
        });
        entries.push({
          ref,
          kind,
          title: roomName(it) + ' / ' + roomName(twin.it),
          dims: w + ' × ' + h + ' m' + (differs ? '*' : ''),
          faces: '2 faces · murs ' + letter(o) + ' / ' + letter(twin.o),
          differs,
        });
        continue;
      }
      for (const g of mine) tags.push({ ref, kind, g, at: mid(g), w: g.w });
      entries.push({
        ref,
        kind,
        title: (o.type || 'Ouverture') + ' · ' + roomName(it) + (qty > 1 ? ' · ×' + qty : ''),
        dims: fmt(o.width) + ' × ' + (Number.isFinite(o.height) ? fmt(o.height) : '—') + ' m',
        faces:
          (pre === 'P' ? '1 face · ' : '') + (lost ? 'non située sur le plan' : 'mur ' + letter(o)),
        differs: false,
      });
    }
  }
  // Portes, puis porte-fenêtres, puis fenêtres : on retrouve vite un repère.
  const order = ['P', 'PF', 'F'],
    rank = (e) => order.indexOf(e.ref.replace(/\d+/, ''));
  entries.sort((x, y) => rank(x) - rank(y));
  return { entries, tags };
}
// Texte sur une ligne : police réduite jusqu'à min, puis coupé avec « … ».
function pcFitText(c, text, size, weight, width, min = 13) {
  let z = size;
  for (; z > min; z--) {
    pcFont(c, z, weight);
    if (c.measureText(text).width <= width) return text;
  }
  pcFont(c, min, weight);
  let t = text;
  while (t.length > 1 && c.measureText(t + '…').width > width) t = t.slice(0, -1).trimEnd();
  return t === text ? text : t + '…';
}
const pcFont = (c, size, weight = 400) => (c.font = weight + ' ' + size + 'px ' + PC_FONT);
export const pcHit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
// Un rectangle touche-t-il ce contour (un de ses murs, ou l'intérieur) ? En pixels.
export function pcHitsWalls(box, pts) {
  return pts.some((a, i) => {
    const b = pts[(i + 1) % pts.length];
    let t0 = 0,
      t1 = 1;
    for (const k of [0, 1]) {
      const d = b[k] - a[k];
      if (Math.abs(d) < 1e-9) {
        if (a[k] <= box[k] || a[k] >= box[k + 2]) return false;
        continue;
      }
      const u = (box[k] - a[k]) / d,
        v = (box[k + 2] - a[k]) / d;
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
    }
    return t1 > t0;
  });
}
const pcHitsRoom = (box, pts) =>
  pcHitsWalls(box, pts) || spInside([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2], pts);

const PC_M = 48, // marge de l'image
  PC_HEAD = 150, // bandeau titre
  PC_FOOT = 64, // pied de page
  PC_PAD = 84, // autour du plan : place des cotes
  PC_STRIP = 64, // légende et échelle, sous le plan
  PC_ROW = 58, // une ouverture du tableau
  PC_NUM = 36, // une pièce numérotée
  PC_COTE = 44; // distance d'une cote à son mur

// Tout ce qui se pose sur le plan, sans rien dessiner : échelle, repères, cotes, textes. Chaque
// élément prend une place libre ; ce qui n'en trouve pas change de forme (cote écrite dans la
// pièce, texte plus court, numéro) au lieu de passer sur un autre (règle AvG du 19/12).
function pcPlan(c, items, grid, tags, marks, area) {
  const shared = sdDrawn(items),
    bb = spBounds(items, []),
    k = Math.min(
      160,
      (area.w - 2 * PC_PAD) / Math.max(1, bb.w),
      (area.h - 2 * PC_PAD) / Math.max(1, bb.h),
    );
  if (!(k > 0)) return null;
  const ox = area.x + (area.w - bb.w * k) / 2 - bb.x * k,
    oy = area.y + (area.h - bb.h * k) / 2 - bb.y * k,
    at = ([x, y]) => [ox + x * k, oy + y * k],
    rooms = new Map(items.map((it) => [it, it.points.map(at)])),
    outlines = [...rooms.values()],
    // Mur vers l'extérieur ; entre deux pièces, l'écart entre elles (la cloison) est rempli.
    wall = Math.max(7, Math.min(15, 0.14 * k)),
    frames = [],
    taken = [],
    free = (box) => !taken.some((t) => pcHit(t, box));
  // Éléments posés faute de place sur un autre : la mise en page en tient compte.
  let crowded = 0;

  // ── Repères des ouvertures : une pastille au centre du cadre ; à côté si l'ouverture est
  // trop petite ou la place prise ──
  const badges = [];
  for (const it of items) {
    if (!it.fp.measured) continue;
    for (const g of spOpeningGeo(it, it.points)) {
      if (shared.skip.has(g.o)) continue;
      const a = at(g.p0),
        z = at(g.p1),
        n = g.n,
        mid = [(g.p0[0] + g.p1[0]) / 2 - n[0] * 0.25, (g.p0[1] + g.p1[1]) / 2 - n[1] * 0.25],
        far = shared.frame.has(g.o)
          ? shared.frame.get(g.o) * k + 4
          : spOutside(grid, mid)
            ? wall + 2
            : SP_WALL * k + 4,
        quad = [
          [a[0] + n[0] * 4, a[1] + n[1] * 4],
          [z[0] + n[0] * 4, z[1] + n[1] * 4],
          [z[0] - n[0] * far, z[1] - n[1] * far],
          [a[0] - n[0] * far, a[1] - n[1] * far],
        ],
        qx = quad.map((q) => q[0]),
        qy = quad.map((q) => q[1]);
      frames.push({
        g,
        quad,
        far,
        box: [Math.min(...qx) - 2, Math.min(...qy) - 2, Math.max(...qx) + 2, Math.max(...qy) + 2],
      });
    }
  }
  pcFont(c, 18, 800);
  for (const t of tags) {
    const { u, n } = t.g,
      deep = ((frames.find((x) => x.g.o === t.g.o)?.far || 4) - 4) / 2,
      p = at(t.at),
      m = t.twin ? p : [p[0] - n[0] * deep, p[1] - n[1] * deep],
      w = c.measureText(t.ref).width + 12,
      h = 24,
      along = Math.abs(u[0]) * w + Math.abs(u[1]) * h,
      across = Math.abs(n[0]) * w + Math.abs(n[1]) * h,
      side = wall / 2 + across / 2 + 6,
      slide = (t.w * k) / 2 + along / 2 + 3,
      spots = [
        [0, side],
        [0, -side],
        [slide, 0],
        [-slide, 0],
        [slide, side],
        [-slide, side],
      ];
    if (t.w * k >= along + 14) spots.unshift([0, 0]);
    const boxes = spots.map(([s, d]) => {
      const x = m[0] + u[0] * s + n[0] * d,
        y = m[1] + u[1] * s + n[1] * d;
      return [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
    });
    const box = boxes.find(free) || boxes[0];
    if (!free(box)) crowded++;
    taken.push(box);
    badges.push({ ref: t.ref, kind: t.kind, box });
  }
  // Une fois les repères posés dessus, les cadres eux-mêmes sont à éviter.
  taken.push(...frames.map((x) => x.box));

  // ── Cotes extérieures : une seule fois par longueur (pas la même cote en haut et en bas),
  // du côté le plus dégagé ; en chaîne avec la cote voisine quand c'est possible ──
  const dims = [],
    sides = new Map(),
    wants = [];
  for (const it of items) {
    if (!it.fp.measured) continue;
    sides.set(it, new Set());
    // Pièce ronde : son diamètre est écrit dans la pièce.
    if (it.r.shape === 'circle') continue;
    const groups = [];
    for (const e of spExterior(it, grid)) {
      const a = it.points[e.i],
        z = it.points[(e.i + 1) % it.points.length],
        L = Math.hypot(z[0] - a[0], z[1] - a[1]),
        out = e.segs.reduce((s, [t0, t1]) => s + t1 - t0, 0);
      if (!(L > 0.3) || out < L * 0.6) continue;
      const edge =
          Math.abs(e.o[0]) > Math.abs(e.o[1])
            ? e.o[0] < 0
              ? a[0] - bb.x
              : bb.x + bb.w - a[0]
            : e.o[1] < 0
              ? a[1] - bb.y
              : bb.y + bb.h - a[1],
        w = { a: at(a), z: at(z), u: e.u, o: e.o, L, edge },
        same = groups.find(
          (g) =>
            Math.abs(g[0].L - L) < 0.005 &&
            Math.abs(g[0].u[0] * e.u[0] + g[0].u[1] * e.u[1]) > 0.99,
        );
      if (same) same.push(w);
      else groups.push([w]);
    }
    const rect = ['rect', 'square'].includes(it.r.shape);
    for (const g of groups) wants.push({ it, rect, walls: g.sort((x, y) => x.edge - y.edge) });
  }
  // Pièces en L d'abord : un rectangle peut toujours écrire « L × l » dans la pièce.
  wants.sort(
    (x, y) =>
      x.rect - y.rect || x.walls.length - y.walls.length || x.walls[0].edge - y.walls[0].edge,
  );
  const dot = (p, o) => p[0] * o[0] + p[1] * o[1];
  for (const want of wants) {
    let placed = null;
    for (const w of want.walls) {
      const chain = dims
        .filter((d) => dot(d.o, w.o) > 0.99)
        .map((d) => dot(d.A, w.o) - dot(w.a, w.o))
        .filter((off) => off >= PC_COTE - 8 && off <= PC_COTE + 90)
        .sort((x, y) => x - y);
      for (const off of [...chain, PC_COTE, PC_COTE + 34, PC_COTE + 68]) {
        const A = [w.a[0] + w.o[0] * off, w.a[1] + w.o[1] * off],
          Z = [w.z[0] + w.o[0] * off, w.z[1] + w.o[1] * off],
          mid = [(A[0] + Z[0]) / 2 + w.o[0] * 16, (A[1] + Z[1]) / 2 + w.o[1] * 16],
          len = Math.hypot(Z[0] - A[0], Z[1] - A[1]);
        pcFont(c, 22, 700);
        const tw = c.measureText(pcLen(w.L)).width / 2 + 5,
          line = [],
          text = [];
        // Le trait garde ses distances des autres murs, sauf à ses bouts (pièce voisine collée).
        for (let s = 7; s <= len - 7; s += 8)
          line.push([A[0] + w.u[0] * s, A[1] + w.u[1] * s, 5, s > 24 && s < len - 24 ? wall : 0]);
        for (let s = -tw + 12; s <= tw - 12 + 0.01; s += Math.max(1, (2 * tw - 24) / 6))
          text.push([mid[0] + w.u[0] * s, mid[1] + w.u[1] * s, 12, wall]);
        const boxes = [...line, ...text].map(([x, y, r, m]) => [x - r, y - r, x + r, y + r, m]);
        if (
          boxes.every(
            (b) =>
              free(b) &&
              b[0] >= area.x - 20 &&
              b[2] <= area.x + area.w + 20 &&
              b[1] >= area.y - 10 &&
              b[3] <= area.y + area.h + 10 &&
              !outlines.some((pts) =>
                pcHitsRoom([b[0] - b[4], b[1] - b[4], b[2] + b[4], b[3] + b[4]], pts),
              ),
          )
        ) {
          placed = { A, Z, mid, o: w.o, text: pcLen(w.L), boxes };
          break;
        }
      }
      if (placed) {
        dims.push(placed);
        taken.push(...placed.boxes);
        sides.get(want.it).add(Math.abs(w.u[0]) > Math.abs(w.u[1]) ? 'h' : 'v');
        break;
      }
    }
  }

  // ── Textes des pièces : du plus complet au plus court, là où il y a de la place (la branche
  // large d'un couloir en L, pas forcément le centre) ; sinon un numéro ──
  const labels = [],
    numbered = [];
  for (const it of items) {
    const r = it.r,
      stair = r.shape === 'stair',
      pts = rooms.get(it),
      m = stair ? null : C.measure(r),
      smoke = spSmoke(r),
      mark = marks.find((mk) => spInside([mk.x, mk.y], it.points)),
      rect = ['rect', 'square'].includes(r.shape) && r.l > 0 && r.w > 0,
      size =
        r.shape === 'circle' && r.l > 0
          ? 'Ø ' + pcLen(r.l)
          : !stair && rect && (sides.get(it)?.size || 0) < 2
            ? fmt(r.l) + ' × ' + fmt(r.w) + ' m'
            : '',
      name = (
        stair && /^cage d.escalier$/i.test(r.name || '') ? 'Escalier' : r.name || 'Pièce'
      ).toUpperCase(),
      m2 = m && Number.isFinite(m.area) ? fmt(m.area) + ' m²' : '',
      hsp = r.h > 0 && !stair ? 'HSP ' + pcLen(r.h) : '',
      smokeText = smoke !== null ? 'Enfumage ' + C.ENFUMAGE[smoke].toLowerCase() : '',
      info = [hsp, smokeText].filter(Boolean),
      words = name.split(' ');
    // Nom sur une ligne, puis sur deux (coupé au plus près du milieu).
    const names = [[name]];
    if (words.length > 1) {
      const cuts = words
        .slice(1)
        .map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
      names.push(
        cuts.sort(
          (p, q) => Math.max(p[0].length, p[1].length) - Math.max(q[0].length, q[1].length),
        )[0],
      );
    }
    const build = (z, title, small) => [
        ...title.map((t) => [t, 28 * z, 800, PC_INK.navy]),
        ...(m2 ? [[m2, 27 * z, 800, PC_INK.navy]] : []),
        ...small.map((t) => [t, Math.max(15, 19 * z), 400, PC_INK.sub]),
        ...(mark ? [[SP_MARK[mark.kind].label, Math.max(15, 20 * z), 800, PC_INK.door]] : []),
      ],
      forms = [];
    for (const z of [1, 0.85, 0.72])
      for (const t of names) forms.push(build(z, t, [size, ...info].filter(Boolean)));
    for (const z of [0.85, 0.72, 0.62])
      for (const t of names) forms.push(build(z, t, [size, hsp].filter(Boolean)));
    // La couleur dit déjà l'enfumage : dans une petite pièce, le nom et les m² suffisent.
    for (const z of [0.72, 0.62, 0.55])
      for (const t of names) forms.push(build(z, t, size ? [size] : []));
    for (const z of [0.72, 0.62, 0.55]) for (const t of names) forms.push(build(z, t, []));
    const xs = pts.map((q) => q[0]),
      ys = pts.map((q) => q[1]),
      x0 = Math.min(...xs),
      y0 = Math.min(...ys),
      gw = Math.max(...xs) - x0,
      gh = Math.max(...ys) - y0,
      mid = [x0 + gw / 2, y0 + gh / 2],
      spots = [mid];
    for (let i = 1; i < 32; i++)
      for (let j = 1; j < 32; j++) spots.push([x0 + (gw * i) / 32, y0 + (gh * j) / 32]);
    const near = spots
      .filter((q) => spInside(q, pts))
      .sort(
        (p, q) =>
          Math.hypot(p[0] - mid[0], p[1] - mid[1]) - Math.hypot(q[0] - mid[0], q[1] - mid[1]),
      );
    // Pièces posées l'une sur l'autre : le texte évite aussi les murs de l'autre.
    const over = outlines.filter(
      (o) =>
        o !== pts &&
        o.some((q) => q[0] > x0) &&
        o.some((q) => q[0] < x0 + gw) &&
        o.some((q) => q[1] > y0) &&
        o.some((q) => q[1] < y0 + gh),
    );
    const spotFor = (w, h, gap) => {
      for (const [x, y] of near) {
        const box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2],
          wide = [box[0] - gap, box[1] - gap, box[2] + gap, box[3] + gap];
        if (
          !pcHitsWalls(wide, pts) &&
          !over.some((o) => pcHitsWalls(box, o)) &&
          free([box[0] - 3, box[1] - 1, box[2] + 3, box[3] + 1])
        )
          return box;
      }
      return null;
    };
    let done = false;
    for (const lines of forms) {
      const w = Math.max(...lines.map(([t, s, b]) => (pcFont(c, s, b), c.measureText(t).width))),
        h = lines.reduce((s, l) => s + l[1] * 1.25, 0),
        box = spotFor(w, h, 9);
      if (!box) continue;
      labels.push({ lines, box, stair });
      taken.push(box);
      done = true;
      break;
    }
    if (done) continue;
    // Pièce minuscule déjà occupée par un repère d'ouverture : la pastille se met au plus près,
    // jamais sur un autre texte ni dans une autre pièce.
    const disc = ([x, y]) => [x - 19, y - 19, x + 19, y + 19],
      around = [];
    for (let d = 0; d <= 120; d += 6)
      for (let a = 0; a < 16; a++)
        around.push([
          mid[0] + d * Math.cos((a * Math.PI) / 8),
          mid[1] + d * Math.sin((a * Math.PI) / 8),
        ]);
    const spot =
        spotFor(38, 38, 4) ||
        around
          .map(disc)
          .find((q) => free(q) && !outlines.some((o) => o !== pts && pcHitsRoom(q, o))),
      box = spot || disc(mid);
    taken.push(box);
    if (!spot) crowded++;
    numbered.push({
      n: numbered.length + 1,
      box,
      text: [r.name || 'Pièce', m2, size, ...info, mark ? SP_MARK[mark.kind].label : '']
        .filter(Boolean)
        .join(' · '),
    });
  }
  return { k, rooms, wall, frames, badges, dims, labels, numbered, crowded };
}

// Mise en page : paysage ou portrait, tableau à droite (1 ou 2 colonnes) ou sous le plan. On
// garde celle où le plan est le plus grand et où tout tient. Beaucoup d'ouvertures : l'image
// s'allonge plutôt que de déborder sur le pied de page.
function pcLayout(c, items, grid, tags, entries, marks) {
  const note = entries.some((e) => e.differs) ? 34 : 0,
    // Hauteur du tableau : pièces numérotées puis ouvertures, sur n colonnes.
    need = (num, n) =>
      (num ? 44 + Math.ceil(num / n) * PC_NUM + 24 : 0) +
      (entries.length ? 44 + Math.ceil(entries.length / n) * PC_ROW + note : 0),
    top = PC_HEAD + 28,
    under = PC_FOOT + 18,
    bb = spBounds(items, []),
    any = entries.length > 0;
  let best = null;
  // H = 0 : hauteur déduite, pour que le plan prenne toute la largeur.
  const test = (W, H, mode) => {
    const inner = W - 2 * PC_M,
      side = mode !== 'below',
      n = side ? (mode === 'side2' ? 2 : 1) : Math.floor(W / 640),
      sideW = side ? (n === 2 ? 840 : 500) : 0,
      w = inner - (side ? sideW + 40 : 0),
      wanted = Math.min(100, (w - 2 * PC_PAD) / Math.max(1, bb.w)) * bb.h + 2 * PC_PAD;
    let num = 0;
    for (let pass = 0; pass < 4; pass++) {
      const table = need(num, n),
        below = PC_STRIP + (side || !table ? 0 : table + 24),
        high = H || Math.ceil(top + Math.max(200, wanted) + below + under),
        full = high - under - top,
        area = { x: PC_M, y: top, w, h: full - below };
      if ((side && table > full) || area.w < 200 || area.h < 200) return;
      const plan = pcPlan(c, items, grid, tags, marks, area);
      if (!plan) return;
      if (plan.numbered.length > num) {
        num = plan.numbered.length;
        continue;
      }
      const score = plan.k * Math.max(0.1, 1 - 0.03 * plan.numbered.length - 0.05 * plan.crowded);
      if (!best || score > best.score * 1.03)
        best = {
          score,
          W,
          H: high,
          plan,
          area,
          table: side
            ? { x: W - PC_M - sideW, y: top, w: sideW, n }
            : { x: PC_M, y: area.y + area.h + PC_STRIP + 24, w: inner, n },
        };
      return;
    }
  };
  for (const [W, H] of [
    [2000, 1414],
    [1414, 2000],
  ])
    for (const mode of any ? ['side', 'side2', 'below'] : ['side', 'below'])
      if (mode !== 'side2' || W > H) test(W, H, mode);
  for (const W of [1414, 2000, 2700]) if (!best || best.score < 60) test(W, 0, 'below');
  return best;
}

// Dessine le plan coté d'un étage sur un canevas ; renvoie le canevas (null si rien à dessiner).
// cv.pcPlan garde les places retenues (tests : aucun texte sur un autre ni sur un mur).
export function planCoteCanvas(p, b, f) {
  const all = C.planLayout(f),
    items = sdWithoutDoubles(all.filter((x) => x.fp.measured || x.r.shape === 'stair'));
  if (!items.some((x) => x.fp.measured)) return null;
  const mission = C.missionOf(p),
    appel = C.appelOf(p),
    grid = spGrid(
      items.map((x) => (x.r.shape === 'stair' ? { ...x, fp: { ...x.fp, measured: true } } : x)),
    ),
    { entries, tags } = pcOpenings(items),
    cv = document.createElement('canvas'),
    c = cv.getContext('2d'),
    font = (size, weight) => pcFont(c, size, weight),
    M = PC_M,
    lay = pcLayout(c, items, grid, tags, entries, f.marks || []);
  if (!lay) return null;
  const { W, H, plan, area, table } = lay,
    { k } = plan;
  cv.width = W;
  cv.height = H;
  cv.pcPlan = { ...plan, area, table, W, H };
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, W, H);
  c.textBaseline = 'alphabetic';

  // ── Bandeau : titre, dossier, surface totale à droite ──
  const measured = items.filter((x) => x.fp.measured && x.r.shape !== 'stair'),
    plural = measured.length > 1 ? 's' : '',
    floors = measured.map((it) => C.measure(it.r).area).filter((v) => Number.isFinite(v)),
    total = floors.reduce((s, v) => s + v, 0),
    totalW = 330;
  c.fillStyle = PC_INK.navy;
  c.fillRect(0, 0, W, PC_HEAD);
  c.fillStyle = '#3aa0d8';
  c.fillRect(M - 18, 30, 8, PC_HEAD - 60);
  c.fillStyle = '#ffffff';
  font(46, 800);
  c.fillText('PLAN D’ENSEMBLE COTÉ', M, 74);
  c.globalAlpha = 0.85;
  const who = [mission.client || p.name || 'Relevé', mission.adresse].filter(Boolean).join('  |  ');
  c.fillText(pcFitText(c, who, 24, 400, W - 2 * M - totalW - 30, 17), M, 108);
  c.globalAlpha = 0.75;
  font(20);
  c.fillText(
    [
      placeLabel(b.floors, f, 'Niveau'),
      appel.rdv ? 'Visite du ' + rpDate(appel.rdv).replace(/ à .*$/, '') : '',
      'Relevé de ' + measured.length + ' pièce' + plural,
    ]
      .filter(Boolean)
      .join(' · '),
    M,
    136,
  );
  c.textAlign = 'right';
  font(17, 700);
  c.fillText('SURFACE TOTALE RELEVÉE', W - M, 46);
  font(17);
  // Une pièce sans surface de sol confirmée n'est pas dans le total : on le dit.
  c.fillText(
    'Sols / ' +
      (floors.length < measured.length ? floors.length + ' pièces sur ' : '') +
      measured.length +
      (floors.length < measured.length ? '' : ' pièce' + plural + ' uniquement'),
    W - M,
    126,
  );
  c.globalAlpha = 1;
  font(48, 800);
  c.fillText(fmt(total) + ' m²', W - M, 98);
  c.textAlign = 'left';

  // ── Pièces : couleur d'enfumage, murs bleu nuit ; escalier hachuré violet ──
  const trace = (pts) => {
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
  };
  // Murs d'abord (débordent vers l'extérieur), pièces par-dessus : deux pièces voisines partagent
  // une seule cloison pleine, et le contour du logement ressort.
  c.lineJoin = 'miter';
  for (const it of items) {
    if (it.r.shape === 'stair') continue;
    trace(plan.rooms.get(it));
    c.strokeStyle = PC_INK.navy;
    c.lineWidth = plan.wall * 2;
    c.stroke();
  }
  for (const it of items) {
    const pts = plan.rooms.get(it);
    trace(pts);
    if (it.r.shape === 'stair') {
      c.fillStyle = '#efe9fb';
      c.fill();
      c.save();
      c.clip();
      c.strokeStyle = PC_INK.stair;
      c.lineWidth = 2;
      const xs = pts.map((q) => q[0]),
        ys = pts.map((q) => q[1]);
      for (let y = Math.min(...ys); y < Math.max(...ys); y += 0.3 * k) {
        c.beginPath();
        c.moveTo(Math.min(...xs), y);
        c.lineTo(Math.max(...xs), y);
        c.stroke();
      }
      c.restore();
      continue;
    }
    const s = spSmoke(it.r);
    c.fillStyle = s === null ? '#ffffff' : PC_SMOKE[s];
    c.fill();
  }
  for (const it of items) {
    trace(plan.rooms.get(it));
    c.strokeStyle = it.r.shape === 'stair' ? PC_INK.stair : PC_INK.navy;
    c.lineWidth = 4;
    c.stroke();
  }
  // Ouvertures : cadre orange (porte) ou trait bleu (fenêtre) dans l'épaisseur du mur.
  // Porte commune : un seul cadre, d'une face à l'autre de la cloison.
  for (const { g, quad } of plan.frames) {
    trace(quad);
    c.fillStyle = '#ffffff';
    c.fill();
    c.lineWidth = 3;
    c.strokeStyle = g.kind === 'door' ? PC_INK.door : PC_INK.win;
    c.stroke();
    if (g.kind !== 'door') {
      const [a, z, y, x] = quad;
      c.beginPath();
      c.moveTo((a[0] + x[0]) / 2, (a[1] + x[1]) / 2);
      c.lineTo((z[0] + y[0]) / 2, (z[1] + y[1]) / 2);
      c.stroke();
    }
  }

  // ── Cotes ──
  for (const d of plan.dims) {
    c.strokeStyle = '#555b63';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(d.A[0], d.A[1]);
    c.lineTo(d.Z[0], d.Z[1]);
    for (const P of [d.A, d.Z]) {
      c.moveTo(P[0] - 6, P[1] + 6);
      c.lineTo(P[0] + 6, P[1] - 6);
      c.moveTo(P[0] - d.o[0] * 22, P[1] - d.o[1] * 22);
      c.lineTo(P[0] + d.o[0] * 6, P[1] + d.o[1] * 6);
    }
    c.stroke();
    // Cote verticale : toujours lue de bas en haut.
    let ang = Math.atan2(d.Z[1] - d.A[1], d.Z[0] - d.A[0]);
    if (ang > Math.PI / 2 - 0.01) ang -= Math.PI;
    if (ang < -Math.PI / 2 - 0.01) ang += Math.PI;
    c.save();
    c.translate(d.mid[0], d.mid[1]);
    c.rotate(ang);
    c.fillStyle = PC_INK.navy;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    font(22, 700);
    c.fillText(d.text, 0, 0);
    c.restore();
  }

  // ── Noms, m², numéros ──
  const disc = (x, y, r, n) => {
    c.fillStyle = PC_INK.navy;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ffffff';
    font(r * 1.15, 800);
    c.textAlign = 'center';
    c.fillText(String(n), x, y + r * 0.42);
    c.textAlign = 'left';
  };
  for (const l of plan.labels) {
    if (l.stair) {
      c.fillStyle = '#ffffff';
      c.fillRect(l.box[0] - 4, l.box[1], l.box[2] - l.box[0] + 8, l.box[3] - l.box[1]);
    }
    let y = l.box[1];
    c.textAlign = 'center';
    for (const [t, s, w, col] of l.lines) {
      y += s * 1.25;
      font(s, w);
      c.fillStyle = col;
      c.fillText(t, (l.box[0] + l.box[2]) / 2, y - s * 0.28);
    }
    c.textAlign = 'left';
  }
  for (const n of plan.numbered)
    disc((n.box[0] + n.box[2]) / 2, (n.box[1] + n.box[3]) / 2, 18, n.n);

  // ── Repères des ouvertures ──
  for (const g of plan.badges) {
    const [x0, y0, x1, y1] = g.box,
      col = g.kind === 'door' ? PC_INK.door : PC_INK.win;
    c.fillStyle = '#ffffff';
    c.strokeStyle = col;
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(x0, y0, x1 - x0, y1 - y0, 5);
    c.fill();
    c.stroke();
    c.fillStyle = col;
    font(18, 800);
    c.textAlign = 'center';
    c.fillText(g.ref, (x0 + x1) / 2, y1 - 6);
    c.textAlign = 'left';
  }

  // ── Sous le plan : barre d'échelle (AvG, modèle du 21/12 : juste quelle que soit l'image),
  // puis légende ──
  let lx = M;
  const ly = area.y + area.h + 28,
    unit = [0.5, 1, 2, 5, 10, 20].find((u) => u * k >= 60) || 20,
    metres = (v) => String(v).replace('.', ',');
  c.fillStyle = PC_INK.navy;
  c.fillRect(lx, ly - 12, unit * k, 9);
  c.strokeStyle = PC_INK.navy;
  c.lineWidth = 2;
  c.strokeRect(lx + unit * k, ly - 12, unit * k, 9);
  font(15);
  c.fillStyle = PC_INK.text;
  c.fillText('0', lx, ly + 16);
  c.textAlign = 'center';
  c.fillText(metres(unit), lx + unit * k, ly + 16);
  c.fillText(metres(unit * 2) + ' m', lx + 2 * unit * k, ly + 16);
  c.textAlign = 'left';
  lx += 2 * unit * k + 50;
  const levels = [...new Set(items.map((it) => spSmoke(it.r)).filter((s) => s !== null))].sort(),
    keys = levels.map((s) => ['box', PC_SMOKE[s], 'Enfumage ' + C.ENFUMAGE[s].toLowerCase()]);
  keys.push(['line', PC_INK.door, 'Porte'], ['line', PC_INK.win, 'Fenêtre']);
  if (items.some((it) => it.r.shape === 'stair')) keys.push(['box', '#efe9fb', 'Escalier']);
  // Sur une ligne si elle tient, sinon sur deux.
  font(17);
  const keyW = keys.map(([, , t]) => 34 + c.measureText(t).width + 26),
    oneLine = keyW.reduce((s, v) => s + v, 0) <= area.x + area.w - lx + 26,
    x0 = lx;
  let ky = ly - 1 - (oneLine ? 0 : 12);
  keys.forEach(([kind, col, label], i) => {
    if (!oneLine && lx > x0 && lx + keyW[i] - 26 > area.x + area.w) {
      lx = x0;
      ky += 26;
    }
    c.fillStyle = col;
    if (kind === 'box') {
      c.fillRect(lx, ky - 14, 26, 18);
      c.strokeStyle = '#b8bec6';
      c.lineWidth = 1;
      c.strokeRect(lx, ky - 14, 26, 18);
    } else c.fillRect(lx, ky - 7, 26, 4);
    c.fillStyle = PC_INK.text;
    font(17);
    c.fillText(label, lx + 34, ky);
    lx += keyW[i];
  });

  // ── Tableau : pièces numérotées, ouvertures ──
  const colW = (table.w - (table.n - 1) * 40) / table.n;
  let y = table.y;
  const heading = (t) => {
    c.fillStyle = PC_INK.navy;
    font(20, 800);
    c.fillText(t, table.x, y + 18);
    c.fillStyle = PC_INK.line;
    c.fillRect(table.x, y + 30, table.w, 2);
    y += 44;
  };
  if (plan.numbered.length) {
    heading('PIÈCES NUMÉROTÉES');
    plan.numbered.forEach((n, i) => {
      const x = table.x + (i % table.n) * (colW + 40),
        yy = y + Math.floor(i / table.n) * PC_NUM;
      disc(x + 14, yy + 14, 14, n.n);
      const t = pcFitText(c, n.text, 18, 700, colW - 40);
      c.fillStyle = PC_INK.text;
      c.fillText(t, x + 40, yy + 20);
    });
    y += Math.ceil(plan.numbered.length / table.n) * PC_NUM + 24;
  }
  if (entries.length) {
    heading('OUVERTURES / FACES');
    // De haut en bas, colonne après colonne : P1, P2, P3… se suivent.
    const perCol = Math.ceil(entries.length / table.n);
    entries.forEach((e, i) => {
      const x = table.x + Math.floor(i / perCol) * (colW + 40),
        yy = y + (i % perCol) * PC_ROW;
      c.fillStyle = e.kind === 'door' ? PC_INK.door : PC_INK.win;
      font(20, 800);
      c.fillText(e.ref, x, yy + 20);
      c.fillStyle = PC_INK.navy;
      c.fillText(pcFitText(c, e.title, 19, 700, colW - 58), x + 58, yy + 20);
      c.fillStyle = PC_INK.text;
      font(18, 600);
      c.fillText(e.dims, x + 58, yy + 43);
      const dw = c.measureText(e.dims).width + 16;
      c.fillStyle = PC_INK.sub;
      c.fillText(pcFitText(c, e.faces, 16, 400, colW - 58 - dw), x + 58 + dw, yy + 43);
      c.fillStyle = PC_INK.line;
      c.fillRect(x, yy + PC_ROW - 5, colW, 1);
    });
    y += perCol * PC_ROW;
    if (entries.some((e) => e.differs)) {
      c.fillStyle = PC_INK.sub;
      c.fillText(
        pcFitText(
          c,
          '* Mesures différentes d’une pièce à l’autre, dans l’ordre des noms. À confirmer.',
          15,
          400,
          table.w,
          11,
        ),
        table.x,
        y + 18,
      );
    }
  }

  cv.pcPlan.end = entries.length || plan.numbered.length ? y : 0; // bas du tableau (tests)

  // ── Pied de page ──
  c.fillStyle = PC_INK.line;
  c.fillRect(M, H - PC_FOOT, W - 2 * M, 2);
  c.fillStyle = PC_INK.sub;
  font(17);
  c.fillText(
    'Métré  |  Plan assemblé à partir des relevés, approximatif et non contractuel. Cotes en mètres.',
    M,
    H - PC_FOOT + 36,
  );
  const now = new Date(),
    two = (v) => String(v).padStart(2, '0');
  c.textAlign = 'right';
  c.fillText(
    two(now.getDate()) + '/' + two(now.getMonth() + 1) + '/' + now.getFullYear(),
    W - M,
    H - PC_FOOT + 36,
  );
  c.textAlign = 'left';
  return cv;
}
// Image JPEG sous 1 Mo : qualité réduite pas à pas si besoin.
export async function planCoteJpeg(cv) {
  for (const qlt of [0.9, 0.82, 0.74, 0.66, 0.58, 0.5, 0.4]) {
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', qlt));
    if (blob && (blob.size <= PC_MAX_BYTES || qlt === 0.4))
      return new Uint8Array(await blob.arrayBuffer());
  }
  return null;
}
// Étages exportables : plan d'ensemble utilisé (pièce placée ou repère) et une pièce mesurée.
export function planCoteFloors(p) {
  const out = [];
  for (const b of p?.buildings || [])
    for (const f of b.floors)
      if (sitePlanUsed(f) && C.planLayout(f).some((x) => x.fp.measured)) out.push({ b, f });
  return out;
}
// 0.64.0 (AvG 21/12) : après le clic, une fenêtre d'aperçu avec de vrais choix (Enregistrer,
// Partager sur tablette, Copier) et un rappel court : l'image est en clair (une plateforme ne lit
// qu'un JPEG normal) et porte le nom du client + l'adresse (obligatoires pour relier le plan au
// dossier). Métré n'envoie rien lui-même. Rien de bloquant.
let pcItems = [],
  pcCurrent = 0;
const pcDesktop = () => window.MetrePlatform?.name === 'windows';
const pcFiles = () => pcItems.map((x) => new File([x.bytes], x.name, { type: 'image/jpeg' }));
function pcCanShare() {
  if (pcDesktop() || !navigator.canShare || !pcItems.length) return false;
  try {
    return navigator.canShare({ files: pcFiles() });
  } catch {
    return false;
  }
}
const pcKo = (n) => Math.max(1, Math.round(n / 1024)) + ' Ko';
function pcRender() {
  const dlg = q('#mw-pc-dialog'),
    it = pcItems[pcCurrent];
  if (!dlg || !it) return;
  const tabs = q('#mw-pc-floors');
  tabs.replaceChildren(
    ...pcItems.map((x, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pc-floor cursor-interaction' + (i === pcCurrent ? ' active' : '');
      b.dataset.pcFloor = String(i);
      b.setAttribute('aria-pressed', String(i === pcCurrent));
      b.textContent = x.label;
      return b;
    }),
  );
  tabs.hidden = pcItems.length < 2;
  q('#mw-pc-img').src = it.url;
  // Porte saisie deux fois, pièce sans mesures : seulement dans ces cas, jamais bloquant.
  const check = q('#mw-pc-check');
  const layout = C.planLayout(it.f),
    doubles = sdDoubles(layout).filter((d) => d.sure),
    missing = layout.filter((x) => !x.fp.measured && x.r.shape !== 'stair');
  check.hidden = !doubles.length && !missing.length;
  check.innerHTML =
    doubles.map(sdDoubleHtml).join('') +
    (missing.length
      ? '<p>⚠ Sans mesures, donc absente' +
        (missing.length > 1 ? 's' : '') +
        ' de l’image : ' +
        missing.map((x) => esc(x.r.name || 'Pièce')).join(', ') +
        '.</p>'
      : '');
  q('#mw-pc-size').textContent = pcKo(it.bytes.length) + ' · sous 1 Mo';
  const desk = pcDesktop(),
    many = pcItems.length > 1;
  q('#mw-pc-save').textContent = desk ? '💾 Enregistrer sous…' : '⬇ Enregistrer';
  q('#mw-pc-share').hidden = !pcCanShare();
  q('#mw-pc-copy').textContent = desk ? '📋 Copier l’image' : '📋 Copier';
  q('#mw-pc-hint').textContent = desk
    ? many
      ? 'Enregistrer sous : une image par étage, dans le dossier choisi. Copier : l’étage affiché.'
      : 'Enregistrer sous : dans le dossier choisi. Copier : pour coller directement dans la plateforme.'
    : many
      ? 'Enregistrer : dans Téléchargements, une image par étage. Copier : l’étage affiché.'
      : 'Enregistrer : dans Téléchargements de la tablette.';
  q('#mw-pc-where').textContent = desk
    ? 'La copie enregistrée reste dans le dossier choisi : supprimez-la après l’envoi.'
    : 'Une copie reste dans Téléchargements, et l’appli choisie pour partager garde la sienne.';
}
function pcClose() {
  const dlg = q('#mw-pc-dialog');
  if (dlg?.open) dlg.close();
}
function pcCleanup() {
  for (const x of pcItems) URL.revokeObjectURL(x.url);
  pcItems = [];
  pcCurrent = 0;
  const img = q('#mw-pc-img');
  if (img) img.removeAttribute('src');
}
function pcDownload(name, bytes) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
  a.download = name;
  root.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
async function pcSave() {
  let saved = 0;
  for (const x of pcItems) {
    let ok;
    if (window.MetrePlatform?.saveJpeg) ok = await window.MetrePlatform.saveJpeg(x.name, x.bytes);
    else {
      pcDownload(x.name, x.bytes);
      ok = true;
    }
    if (ok) saved++;
  }
  if (!saved) return message('Enregistrement annulé.');
  message(
    'Plan coté enregistré : ' +
      saved +
      ' image' +
      (saved > 1 ? 's' : '') +
      ' JPEG' +
      (pcDesktop() ? '.' : ' dans Téléchargements.'),
  );
  pcClose();
}
async function pcShare() {
  try {
    await navigator.share({ files: pcFiles(), title: 'Métré — plan coté' });
    message('Plan coté partagé.');
    pcClose();
  } catch (err) {
    if (err?.name !== 'AbortError')
      message('Partage impossible sur cet appareil : utilisez Enregistrer.', true);
  }
}
async function pcCopy() {
  const it = pcItems[pcCurrent];
  if (!it) return;
  try {
    if (window.MetrePlatform?.copyImage) await window.MetrePlatform.copyImage(it.bytes);
    else {
      // Le presse-papiers des navigateurs n'accepte que le PNG.
      const png = await new Promise((ok) => it.canvas.toBlob(ok, 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    }
    message('Image copiée (' + it.label + ') : collez-la dans la plateforme.');
  } catch {
    message('Copie impossible sur cet appareil : utilisez Enregistrer.', true);
  }
}
export async function exportPlanCote(show = 0) {
  const { p } = ctx(),
    floors = planCoteFloors(p);
  if (!floors.length) {
    message('Placez d’abord les pièces sur le plan d’ensemble (🗺 Plan) : l’image en part.', true);
    return;
  }
  pcCleanup();
  for (const { b, f } of floors) {
    const cv = planCoteCanvas(p, b, f),
      bytes = cv && (await planCoteJpeg(cv));
    if (!bytes) continue;
    const label = placeLabel(b.floors, f, 'Niveau'),
      name =
        [fileSafe(C.missionOf(p).client || p.name || 'dossier'), fileSafe(label), 'plan-cote']
          .join('-')
          .slice(0, 76) + '.jpg';
    pcItems.push({
      label: (p.buildings.length > 1 ? placeLabel(p.buildings, b, 'Bâtiment') + ' · ' : '') + label,
      name,
      bytes,
      canvas: cv,
      f,
      url: URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })),
    });
  }
  if (!pcItems.length) return message('Image impossible à fabriquer.', true);
  pcCurrent = Math.min(show, pcItems.length - 1);
  pcRender();
  const dlg = q('#mw-pc-dialog');
  if (!dlg.open) dlg.showModal();
}
export function setupPlanCote() {
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-export-plan-cote]'))
      exportPlanCote().catch((err) => message(err.message, true));
  });
  const dlg = q('#mw-pc-dialog');
  if (!dlg) return;
  dlg.addEventListener('close', pcCleanup);
  dlg.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.sdKeep) {
      const now = pcCurrent;
      if (sdDoubleClick(pcItems[now].f, t.dataset, render))
        exportPlanCote(now).catch((err) => message(err.message, true));
    } else if (t.dataset.pcFloor) {
      pcCurrent = +t.dataset.pcFloor;
      pcRender();
    } else if (t.id === 'mw-pc-close') pcClose();
    else if (t.id === 'mw-pc-save') pcSave().catch((err) => message(err.message, true));
    else if (t.id === 'mw-pc-share') pcShare();
    else if (t.id === 'mw-pc-copy') pcCopy();
  });
}

export { pcItems };
