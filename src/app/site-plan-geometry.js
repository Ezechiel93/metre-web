/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Plan d'ensemble : formes, ouvertures, murs extérieurs, chevauchements et vides (0.49.0).

import { C } from './base.js';

const SP_SNAP = 0.05;
export const SP_PRINT_SMOKE = ['#2f8a4e', '#c99a00', '#e07800', '#c62d1f', '#3b2420'];
export const SP_MARK = {
  feu: { icon: '🔥', sign: 'flame', label: 'Départ du feu', color: '#c62d1f' },
  eau: { icon: '💧', sign: 'droplets', label: 'Départ des eaux', color: '#1f5fbf' },
};
// Épaisseur de cloison (mètres) : écart laissé par l'aimant entre deux pièces voisines.
export const SP_WALL = 0.1;
// Murs dessinés : un trait épais autour de chaque pièce ; un écart de moins de 25 cm entre deux
// pièces se lit donc comme une cloison, pas comme un trou.
export const SP_WALL_DRAW = 0.26;
export const spRound = (v) => Number((Math.round(v / SP_SNAP) * SP_SNAP).toFixed(2));
export const spNum = (v) => String(Math.round(v * 1000) / 1000);

// Enfumage affiché d'une pièce (cage d'escalier : le niveau le plus fort).
export function spSmoke(r) {
  if (r.shape === 'stair')
    return r.stair.levels.reduce(
      (a, lv) => (Number.isInteger(lv.smoke) && lv.smoke > (a ?? -1) ? lv.smoke : a),
      null,
    );
  return Number.isInteger(r.enfumage) ? r.enfumage : null;
}
export function spDone(r) {
  const m = C.measure(r);
  return !m.error && m.valid;
}
export function spBounds(items, marks) {
  const xs = [],
    ys = [];
  for (const it of items)
    for (const [x, y] of it.points) {
      xs.push(x);
      ys.push(y);
    }
  for (const m of marks || []) {
    xs.push(m.x - 0.5, m.x + 0.5);
    ys.push(m.y - 0.5, m.y + 0.5);
  }
  if (!xs.length) return { x: 0, y: 0, w: 8, h: 6 };
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
// Point dans le polygone (lancer de rayon).
export function spInside([x, y], pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i],
      [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// Largeur libre à l'intérieur de la pièce sur l'horizontale passant par (x, y).
function spSpan([x, y], pts) {
  let left = -Infinity,
    right = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i],
      [xj, yj] = pts[j];
    if (yi > y === yj > y || yi === yj) continue;
    const cx = ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (cx <= x) left = Math.max(left, cx);
    else right = Math.min(right, cx);
  }
  return Number.isFinite(left) && Number.isFinite(right)
    ? { x: (left + right) / 2, w: right - left }
    : null;
}
function spEdgeDistance([x, y], pts) {
  let d = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[j],
      [bx, by] = pts[i],
      l2 = (bx - ax) ** 2 + (by - ay) ** 2,
      t = l2 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l2)) : 0;
    d = Math.min(d, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
  }
  return d;
}
// Place et taille de l'étiquette : dans la pièce (pièce en L, couloir coudé…), nom puis surface
// en m² (AvG 19/12 : toujours la surface). Règle AvG : aucun texte ne chevauche un autre texte
// ni un mur. L'étiquette garde donc une marge = demi-mur (clear), et rétrécit
// plutôt que de déborder.
export function spLabel(pts, w, h, name, sub, fs, clear) {
  // Nom long : sur deux lignes (coupé à l'espace le plus proche du milieu) plutôt que réduit,
  // pour garder la même taille de nom dans toutes les pièces de l'étage (AvG 19/12).
  const splits = [[name]],
    words = name.split(' ');
  if (words.length > 1) {
    let bestCut = null;
    for (let k = 1; k < words.length; k++) {
      const l1 = words.slice(0, k).join(' '),
        l2 = words.slice(k).join(' '),
        m = Math.max(l1.length, l2.length);
      if (!bestCut || m < bestCut.m) bestCut = { m, lines: [l1, l2] };
    }
    splits.push(bestCut.lines);
  }
  // Le rectangle du texte (marge du mur comprise) touche-t-il un mur ? (0.65.0 : pièce en L,
  // le texte recentré pouvait passer sur le mur du creux.)
  const hits = (x, y, hw, hh) =>
    pts.some((a, i) => {
      const b = pts[(i + 1) % pts.length];
      let t0 = 0,
        t1 = 1;
      for (const [p, d, lo, hi] of [
        [a[0], b[0] - a[0], x - hw, x + hw],
        [a[1], b[1] - a[1], y - hh, y + hh],
      ]) {
        if (Math.abs(d) < 1e-9) {
          if (p <= lo || p >= hi) return false;
          continue;
        }
        const u = (lo - p) / d,
          v = (hi - p) / d;
        t0 = Math.max(t0, Math.min(u, v));
        t1 = Math.min(t1, Math.max(u, v));
      }
      return t1 - t0 > 1e-9;
    });
  const size = (pt, lines) => {
    const span = spSpan(pt, pts);
    if (!span) return null;
    const x = span.x,
      room = Math.max(0, span.w - 2 * clear),
      fit = (text, max) => Math.min(max, room / (0.62 * Math.max(2, text.length)));
    let nameFs = Math.min(...lines.map((l) => fit(l, fs)), sub ? fit(sub, fs) / 0.8 : fs);
    for (let k = 0; k < 60; k++, nameFs *= 0.95) {
      const subFs = sub ? nameFs * 0.8 : 0,
        hh = (lines.length * nameFs * 1.25 + subFs * 1.3) / 2,
        hw = Math.max(...lines.map((l) => l.length * nameFs * 0.31), sub.length * subFs * 0.31);
      if (!hits(x, pt[1], hw + clear, hh + clear)) return { x, y: pt[1], nameFs, subFs, lines };
    }
    return null;
  };
  let best = null;
  const consider = (pt) => {
    if (!spInside(pt, pts)) return;
    for (const lines of splits) {
      const c = size(pt, lines);
      if (!c) continue;
      // Préférence : plus grand texte, puis une seule ligne, puis près du centre.
      const score =
        c.nameFs -
        (lines.length > 1 ? 0.02 * fs : 0) -
        0.002 * Math.hypot(pt[0] - w / 2, pt[1] - h / 2);
      if (!best || score > best.score) best = { ...c, score };
    }
  };
  consider([w / 2, h / 2]);
  if (!best || best.nameFs < fs * 0.999)
    for (let i = 1; i < 20; i++)
      for (let j = 1; j < 20; j++) consider([(w * i) / 20, (h * j) / 20]);
  return (
    best || { x: w / 2, y: h / 2, nameFs: fs * 0.3, subFs: sub ? fs * 0.24 : 0, lines: [name] }
  );
}
export const spIsWindow = (t) => /fen[eê]tre|baie|vasistas|velux|ch[aâ]ssis/i.test(t || '');
// Ouvertures posées sur les murs de la pièce : mur (indice), début le long du mur, largeur, sorte.
function spOpeningSpans(it, pts) {
  const r = it.r,
    out = [];
  if (!Array.isArray(r.openings) || r.shape === 'circle' || !it.fp.measured) return out;
  for (const o of r.openings) {
    const i = /^wall[A-Z]$/.test(o.wall) ? o.wall.charCodeAt(4) - 65 : -1;
    if (!(i >= 0 && i < pts.length) || !(o.width > 0)) continue;
    const a = pts[i],
      b = pts[(i + 1) % pts.length],
      len = Math.hypot(b[0] - a[0], b[1] - a[1]),
      w = o.width,
      qty = Math.max(1, Math.min(10, o.qty || 1));
    if (!(len > w * qty)) continue;
    // Tout ce qui n'est pas une fenêtre (porte, passage, trappe…) est dessiné comme une porte.
    const kind = spIsWindow(o.type) ? 'window' : 'door';
    for (let k = 0; k < qty; k++)
      out.push({
        i,
        w,
        kind,
        o,
        start:
          qty === 1 && Number.isFinite(o.offset)
            ? Math.min(Math.max(0, o.offset), len - w)
            : ((len - qty * w) / (qty + 1)) * (k + 1) + w * k,
      });
  }
  return out;
}
// Géométrie des ouvertures d'une pièce (coordonnées de la pièce) : début p0, fin p1, normale n
// vers l'intérieur.
export function spOpeningGeo(it, pts) {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const sign = area > 0 ? 1 : -1;
  return spOpeningSpans(it, pts).map((sp) => {
    const a = pts[sp.i],
      b = pts[(sp.i + 1) % pts.length],
      len = Math.hypot(b[0] - a[0], b[1] - a[1]),
      u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len],
      n = [-u[1] * sign, u[0] * sign],
      p0 = [a[0] + u[0] * sp.start, a[1] + u[1] * sp.start],
      p1 = [p0[0] + u[0] * sp.w, p0[1] + u[1] * sp.w];
    return { ...sp, u, n, p0, p1 };
  });
}
// Portes et fenêtres d'après les ouvertures relevées, dessinées de la même façon (AvG 19/12) :
// un cadre dans l'épaisseur du mur, orange pour une porte, bleu pour une fenêtre ; plus de
// battant ni d'arc. Un passage est dessiné comme une porte (AvG : « passage fermé comme sur la
// maquette »).
const SP_DOOR_OUT = 0.05;
export const SP_DOOR = { stroke: '#e86f00', fill: '#ffd9b3' };
export function spOpenings(it, pts, print, ext = [], shared = null) {
  const line = (p, q, color, width = 1.8) =>
      '<line x1="' +
      spNum(p[0]) +
      '" y1="' +
      spNum(p[1]) +
      '" x2="' +
      spNum(q[0]) +
      '" y2="' +
      spNum(q[1]) +
      '" stroke="' +
      color +
      '" stroke-width="' +
      width +
      '" vector-effect="non-scaling-stroke"/>',
    poly = (q) => q.map((v) => spNum(v[0]) + ',' + spNum(v[1])).join(' '),
    out = [];
  for (const g of spOpeningGeo(it, pts)) {
    // Porte commune à deux pièces : un seul cadre, à travers toute la cloison.
    if (shared?.skip.has(g.o)) continue;
    const { p0, p1, n } = g,
      off = (p, d) => [p[0] - n[0] * d, p[1] - n[1] * d],
      mid = g.start + g.w / 2,
      // Sur un mur extérieur, le cadre traverse tout le mur épais.
      outside = ext.some((e) => e.i === g.i && e.segs.some(([t0, t1]) => mid >= t0 && mid <= t1)),
      depth = shared?.frame.has(g.o)
        ? shared.frame.get(g.o) + SP_DOOR_OUT
        : SP_WALL_DRAW / 2 + (outside ? SP_EXT : 0) + 0.01,
      // Porte commune : le cadre dépasse un peu des deux côtés pour rester lisible.
      near = shared?.frame.has(g.o) ? -SP_DOOR_OUT : 0;
    const door = g.kind === 'door',
      ink = door ? SP_DOOR.stroke : print ? '#1f5fbf' : 'var(--brand)',
      paper = door ? SP_DOOR.fill : print ? '#ffffff' : 'var(--paper)';
    out.push(
      '<g class="' +
        (door ? 'sp-door' : 'sp-win') +
        '"><polygon points="' +
        poly([off(p0, near + 0.01), off(p1, near + 0.01), off(p1, depth), off(p0, depth)]) +
        '" fill="' +
        (print ? '#ffffff' : 'var(--paper)') +
        '"/><polygon points="' +
        poly([
          off(p0, near + 0.02),
          off(p1, near + 0.02),
          off(p1, depth - 0.01),
          off(p0, depth - 0.01),
        ]) +
        '" fill="' +
        paper +
        '" stroke="' +
        ink +
        '" stroke-width="1.8" vector-effect="non-scaling-stroke"/>' +
        line(off(p0, (near + depth + 0.01) / 2), off(p1, (near + depth + 0.01) / 2), ink) +
        '</g>',
    );
  }
  return out.join('');
}
// Murs extérieurs (AvG 19/12) : portions de mur qui donnent dehors (pas sur un vide intérieur), dessinées plus
// épaisses que les cloisons pour lire le contour du logement. Renvoie, en coordonnées de la
// pièce, pour chaque mur i : les portions [t0, t1] le long du mur qui donnent dehors.
export const SP_EXT = 0.2;
export function spExterior(it, grid) {
  const P = it.points;
  let area = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const sg = area > 0 ? 1 : -1,
    out = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[(i + 1) % P.length],
      len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!(len > 0)) continue;
    const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len],
      o = [u[1] * sg, -u[0] * sg],
      n = Math.max(1, Math.ceil(len / 0.1)),
      segs = [];
    let run = null;
    for (let k = 0; k <= n; k++) {
      const t = (len * k) / n,
        ext = spOutside(grid, [a[0] + u[0] * t + o[0] * 0.25, a[1] + u[1] * t + o[1] * 0.25]);
      if (ext && run === null) run = t;
      if (run !== null && (!ext || k === n)) {
        const end = ext ? t : (len * (k - 1)) / n;
        if (end - run > 0.05) segs.push([run, end]);
        run = null;
      }
    }
    if (segs.length) out.push({ i, u, o, segs });
  }
  return out;
}
// Chevauchement de deux pièces (points absolus) : nombre de points d'une grille de 10 cm pris
// dans B qui tombent dans A, ou à moins de g de ses murs (g = cloison). 0 = aucun contact.
export function spClash(A, B, g = 0) {
  const box = (P) => {
    const xs = P.map((q) => q[0]),
      ys = P.map((q) => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  const a = box(A),
    b = box(B),
    x0 = Math.max(a[0] - g, b[0]),
    y0 = Math.max(a[1] - g, b[1]),
    x1 = Math.min(a[2] + g, b[2]),
    y1 = Math.min(a[3] + g, b[3]);
  if (x1 <= x0 || y1 <= y0) return 0;
  let n = 0;
  for (let y = y0 + 0.05; y < y1; y += 0.1)
    for (let x = x0 + 0.05; x < x1; x += 0.1) {
      const pt = [x, y];
      if (!spInside(pt, B)) continue;
      if (spInside(pt, A) || (g > 0 && spEdgeDistance(pt, A) < g - 0.005)) n++;
    }
  return n;
}
// Paires de pièces qui se chevauchent vraiment (plus de 3 dm²) : hachurées en rouge. À l'écran,
// l'escalier et les pièces sans mesures comptent aussi (0.82.0).
export function spOverlaps(items, print) {
  const rooms = items.filter((x) => !print || (x.fp.measured && x.r.shape !== 'stair')),
    out = [];
  for (let i = 0; i < rooms.length; i++)
    for (let j = i + 1; j < rooms.length; j++)
      if (spClash(rooms[i].points, rooms[j].points) >= 3) out.push([rooms[i], rooms[j]]);
  return out;
}
// Vides fermés à l'intérieur du logement (placard, gaine, pièce non mesurée) : hachurés
// « non relevé ». Les écarts ouverts vers l'extérieur et les petits trous ne comptent pas.
// Grille de 10 cm de l'étage : cases occupées (pièce ou mur) et cases à l'extérieur du logement
// (reliées au bord). Sert aux vides « non relevé » et aux murs extérieurs.
export function spGrid(items) {
  const rooms = items.filter((x) => x.fp.measured);
  if (!rooms.length) return null;
  const bb = spBounds(rooms, []),
    c = 0.1,
    nx = Math.ceil(bb.w / c) + 2,
    ny = Math.ceil(bb.h / c) + 2;
  if (nx * ny > 90000) return null;
  const x0 = bb.x - c,
    y0 = bb.y - c,
    pad = SP_WALL_DRAW / 2;
  const full = new Uint8Array(nx * ny);
  for (const it of rooms) {
    const i0 = Math.max(0, Math.floor((it.x - pad - x0) / c)),
      i1 = Math.min(nx - 1, Math.ceil((it.x + it.w + pad - x0) / c)),
      j0 = Math.max(0, Math.floor((it.y - pad - y0) / c)),
      j1 = Math.min(ny - 1, Math.ceil((it.y + it.h + pad - y0) / c));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * nx + i;
        if (full[k]) continue;
        const pt = [x0 + (i + 0.5) * c, y0 + (j + 0.5) * c];
        if (spInside(pt, it.points) || spEdgeDistance(pt, it.points) <= pad) full[k] = 1;
      }
  }
  // Extérieur : tout ce qui touche le bord, de proche en proche.
  const outside = new Uint8Array(nx * ny),
    stack = [];
  for (let i = 0; i < nx; i++) stack.push(i, (ny - 1) * nx + i);
  for (let j = 0; j < ny; j++) stack.push(j * nx, j * nx + nx - 1);
  while (stack.length) {
    const k = stack.pop();
    if (outside[k] || full[k]) continue;
    outside[k] = 1;
    const i = k % nx,
      j = (k - i) / nx;
    if (i > 0) stack.push(k - 1);
    if (i < nx - 1) stack.push(k + 1);
    if (j > 0) stack.push(k - nx);
    if (j < ny - 1) stack.push(k + nx);
  }
  return { c, nx, ny, x0, y0, full, outside };
}
// Vrai si le point (mètres) est dehors : hors de la grille ou relié au bord sans traverser de pièce.
export function spOutside(grid, [x, y]) {
  if (!grid) return true;
  const i = Math.floor((x - grid.x0) / grid.c),
    j = Math.floor((y - grid.y0) / grid.c);
  if (i < 0 || j < 0 || i >= grid.nx || j >= grid.ny) return true;
  return grid.outside[j * grid.nx + i] === 1;
}
export function spVoids(items, print, grid) {
  if (!grid || items.filter((x) => x.fp.measured).length < 2) return '';
  const { c, nx, ny, x0, y0, full, outside } = grid;
  // Vides intérieurs, par morceau : au moins 0,3 m² pour être dessiné.
  const seen = new Uint8Array(nx * ny),
    out = [];
  for (let k0 = 0; k0 < nx * ny; k0++) {
    if (full[k0] || outside[k0] || seen[k0]) continue;
    const cells = [],
      st = [k0];
    seen[k0] = 1;
    while (st.length) {
      const k = st.pop(),
        i = k % nx,
        j = (k - i) / nx;
      cells.push(k);
      for (const n of [i > 0 && k - 1, i < nx - 1 && k + 1, j > 0 && k - nx, j < ny - 1 && k + nx])
        if (n !== false && !full[n] && !outside[n] && !seen[n]) {
          seen[n] = 1;
          st.push(n);
        }
    }
    if (cells.length * c * c < 0.3) continue;
    const rows = new Map();
    let sx = 0,
      sy = 0;
    for (const k of cells) {
      const i = k % nx,
        j = (k - i) / nx;
      sx += i;
      sy += j;
      if (!rows.has(j)) rows.set(j, []);
      rows.get(j).push(i);
    }
    const parts = [];
    for (const [j, is] of rows) {
      is.sort((a, b) => a - b);
      let start = is[0],
        prev = is[0];
      for (const i of [...is.slice(1), null]) {
        if (i === prev + 1) {
          prev = i;
          continue;
        }
        parts.push(
          '<rect x="' +
            spNum(x0 + start * c) +
            '" y="' +
            spNum(y0 + j * c) +
            '" width="' +
            spNum((prev - start + 1) * c + 0.002) +
            '" height="' +
            spNum(c + 0.002) +
            '"/>',
        );
        start = prev = i;
      }
    }
    const cx = x0 + (sx / cells.length + 0.5) * c,
      cy = y0 + (sy / cells.length + 0.5) * c,
      ci = Math.round(cx / c - x0 / c - 0.5),
      cj = Math.round(cy / c - y0 / c - 0.5);
    // Largeur libre sur la ligne du milieu : le texte tient dedans, sinon il n'est pas écrit.
    let li = ci,
      ri = ci;
    const empty = (i) => i >= 0 && i < nx && !full[cj * nx + i] && !outside[cj * nx + i];
    while (empty(li - 1)) li--;
    while (empty(ri + 1)) ri++;
    const vfs = Math.min(0.22, ((ri - li + 1) * c - 0.12) / (0.62 * 10));
    out.push(
      '<g class="sp-void" fill="url(#sp-hatch)">' +
        parts.join('') +
        '</g>' +
        (empty(ci) && vfs >= 0.1
          ? '<text class="sp-void-text" x="' +
            spNum(x0 + ((li + ri + 1) / 2) * c) +
            '" y="' +
            spNum(cy + vfs * 0.35) +
            '" font-size="' +
            spNum(vfs) +
            '" text-anchor="middle"' +
            (print ? ' fill="#4a5361"' : '') +
            '>non relevé</text>'
          : ''),
    );
  }
  return out.join('');
}
