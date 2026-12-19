/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Plan d'ensemble d'un étage (0.49.0, AvG 19/12, piste A) : les pièces arrivent à l'échelle
// d'après leurs cotes, on les fait glisser au doigt ; couleurs d'enfumage ; repères du départ
// du sinistre (feu ou eau). Rien d'obligatoire : sans y toucher, les pièces sont rangées seules.
// Script classique partagé avec les autres fichiers de src/app/ (portée globale commune),
// chargé avant src/app.js ; voir docs/architecture.md.

const sitePlanDialog = document.createElement('dialog');
// État d'affichage seulement (rien d'enregistré) : étage, couleurs, sélection, repère à poser,
// cadrage (viewBox en mètres).
let sitePlan = null;
const SP_SNAP = 0.05;
const SP_PRINT_SMOKE = ['#2f8a4e', '#c99a00', '#e07800', '#c62d1f', '#3b2420'];
const SP_MARK = {
  feu: { icon: '🔥', label: 'Départ du feu', color: '#c62d1f' },
  eau: { icon: '💧', label: 'Départ des eaux', color: '#1f5fbf' },
};
// Épaisseur de cloison (mètres) : écart laissé par l'aimant entre deux pièces voisines.
const SP_WALL = 0.1;
// Murs dessinés : un trait épais autour de chaque pièce ; un écart de moins de 25 cm entre deux
// pièces se lit donc comme une cloison, pas comme un trou.
const SP_WALL_DRAW = 0.26;
const spRound = (v) => Number((Math.round(v / SP_SNAP) * SP_SNAP).toFixed(2));
const spNum = (v) => String(Math.round(v * 1000) / 1000);

// Enfumage affiché d'une pièce (cage d'escalier : le niveau le plus fort).
function spSmoke(r) {
  if (r.shape === 'stair')
    return r.stair.levels.reduce(
      (a, lv) => (Number.isInteger(lv.smoke) && lv.smoke > (a ?? -1) ? lv.smoke : a),
      null,
    );
  return Number.isInteger(r.enfumage) ? r.enfumage : null;
}
function spDone(r) {
  const m = C.measure(r);
  return !m.error && m.valid;
}
function spBounds(items, marks) {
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
function spInside([x, y], pts) {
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
function spLabel(pts, w, h, name, sub, fs, clear) {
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
  const size = (pt, lines) => {
    const span = spSpan(pt, pts);
    if (!span) return null;
    const x = span.x,
      room = Math.max(
        0,
        2 * Math.min(x - (span.x - span.w / 2), span.x + span.w / 2 - x) - 2 * clear,
      ),
      half = Math.max(0, spEdgeDistance(pt, pts) - clear),
      fit = (text, max) => Math.min(max, room / (0.62 * Math.max(2, text.length)));
    let nameFs = Math.min(...lines.map((l) => fit(l, fs)), sub ? fit(sub, fs) / 0.8 : fs),
      subFs = sub ? nameFs * 0.8 : 0;
    const height = lines.length * nameFs * 1.25 + subFs * 1.3;
    if (height > 2 * half) {
      const k = (2 * half) / height;
      nameFs *= k;
      subFs *= k;
    }
    return { x, y: pt[1], nameFs, subFs, lines };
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
const spIsWindow = (t) => /fen[eê]tre|baie|vasistas|velux|ch[aâ]ssis/i.test(t || '');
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
function spOpeningGeo(it, pts) {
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
const SP_DOOR = { stroke: '#e86f00', fill: '#ffd9b3' };
function spOpenings(it, pts, print, ext = []) {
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
    const { p0, p1, n } = g,
      off = (p, d) => [p[0] - n[0] * d, p[1] - n[1] * d],
      mid = g.start + g.w / 2,
      // Sur un mur extérieur, le cadre traverse tout le mur épais.
      outside = ext.some((e) => e.i === g.i && e.segs.some(([t0, t1]) => mid >= t0 && mid <= t1)),
      depth = SP_WALL_DRAW / 2 + (outside ? SP_EXT : 0) + 0.01;
    const door = g.kind === 'door',
      ink = door ? SP_DOOR.stroke : print ? '#1f5fbf' : 'var(--brand)',
      paper = door ? SP_DOOR.fill : print ? '#ffffff' : 'var(--paper)';
    out.push(
      '<g class="' +
        (door ? 'sp-door' : 'sp-win') +
        '"><polygon points="' +
        poly([off(p0, 0.01), off(p1, 0.01), off(p1, depth), off(p0, depth)]) +
        '" fill="' +
        (print ? '#ffffff' : 'var(--paper)') +
        '"/><polygon points="' +
        poly([off(p0, 0.02), off(p1, 0.02), off(p1, depth - 0.01), off(p0, depth - 0.01)]) +
        '" fill="' +
        paper +
        '" stroke="' +
        ink +
        '" stroke-width="1.8" vector-effect="non-scaling-stroke"/>' +
        line(off(p0, (depth + 0.01) / 2), off(p1, (depth + 0.01) / 2), ink) +
        '</g>',
    );
  }
  return out.join('');
}
// Murs extérieurs (AvG 19/12) : portions de mur qui donnent dehors (pas sur un vide intérieur), dessinées plus
// épaisses que les cloisons pour lire le contour du logement. Renvoie, en coordonnées de la
// pièce, pour chaque mur i : les portions [t0, t1] le long du mur qui donnent dehors.
const SP_EXT = 0.2;
function spExterior(it, grid) {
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
function spClash(A, B, g = 0) {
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
// Paires de pièces qui se chevauchent vraiment (plus de 3 dm²) : hachurées en rouge.
function spOverlaps(items) {
  const rooms = items.filter((x) => x.fp.measured && x.r.shape !== 'stair'),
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
function spGrid(items) {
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
function spOutside(grid, [x, y]) {
  if (!grid) return true;
  const i = Math.floor((x - grid.x0) / grid.c),
    j = Math.floor((y - grid.y0) / grid.c);
  if (i < 0 || j < 0 || i >= grid.nx || j >= grid.ny) return true;
  return grid.outside[j * grid.nx + i] === 1;
}
function spVoids(items, print, grid) {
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
// Dessin du plan (contenu SVG, en mètres), en couches : murs, pièces, portes et fenêtres,
// noms et surfaces, repères. Chaque élément d'une pièce porte data-sp-of pour suivre le glisser.
// print : couleurs fixes pour le PDF.
function sitePlanContent(f, opts = {}) {
  const items = C.planLayout(f),
    marks = f.marks || [],
    span = opts.span || Math.max(4, ...[spBounds(items, marks)].map((b) => Math.max(b.w, b.h))),
    fs = Math.max(0.2, Math.min(0.42, span / 32)),
    wallInk = opts.print ? '#5b6470' : 'var(--sp-wall)',
    grid = spGrid(items);
  const walls = [],
    rooms = [],
    openings = [],
    labels = [];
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
    openings.push(at(it, 'sp-open', spOpenings(it, pts, opts.print, ext)));
    // AvG 19/12 : pas de cotes de murs sur le plan d'ensemble (le nom et les m² suffisent).
    const name = r.name || 'Pièce',
      lb = spLabel(pts, it.w, it.h, name, sub, fs, SP_WALL_DRAW / 2 + 0.04),
      top = lb.y - (lb.lines.length * lb.nameFs * 1.25 + lb.subFs * 1.3) / 2;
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
          (sub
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
      rad = Math.max(0.28, fs * 1.05);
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
  const overlaps = spOverlaps(items),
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
      '<g class="sp-layer-open">' +
      openings.join('') +
      '</g><g class="sp-layer-labels">' +
      labels.join('') +
      '</g>' +
      markOut.join(''),
    items,
    overlaps: overlaps.length,
  };
}

// Page du rapport PDF : un plan par étage dont le plan a été utilisé (pièce placée ou repère).
function sitePlanUsed(f) {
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
function sitePlanReportPages(p) {
  const pages = [];
  for (const b of p.buildings)
    for (const f of b.floors) {
      if (!sitePlanUsed(f)) continue;
      const { svg, items } = sitePlanContent(f, { print: true }),
        bb = spBounds(items, f.marks),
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

// ── Écran « Plan d'ensemble » ─────────────────────────────────────────────────────────────
function spFloor() {
  const { b } = ctx();
  return b?.floors.find((x) => x.id === sitePlan?.fid) || null;
}
function spFit(f) {
  const bb = spBounds(C.planLayout(f), f.marks),
    pad = 1;
  sitePlan.userView = false;
  sitePlan.vb = {
    x: bb.x - pad,
    y: bb.y - pad,
    w: Math.max(6, bb.w + 2 * pad),
    h: Math.max(5, bb.h + 2 * pad),
  };
}
function openSitePlan() {
  const { f } = ctx();
  if (!f) return;
  if (typeof closeSheets === 'function') closeSheets();
  sitePlan = { fid: f.id, mode: 'smoke', sel: null, selMark: null, arm: null, vb: null };
  spFit(f);
  renderSitePlan();
  if (!sitePlanDialog.open) sitePlanDialog.showModal();
}
function renderSitePlan() {
  if (!sitePlan) return;
  const { b } = ctx(),
    f = spFloor();
  if (!f) {
    if (sitePlanDialog.open) sitePlanDialog.close();
    return;
  }
  if (sitePlan.sel && !f.rooms.some((r) => r.id === sitePlan.sel)) sitePlan.sel = null;
  if (sitePlan.selMark !== null && !(f.marks || [])[sitePlan.selMark]) sitePlan.selMark = null;
  const vb = sitePlan.vb,
    { svg, items, overlaps } = sitePlanContent(f, {
      mode: sitePlan.mode,
      sel: sitePlan.sel,
      selMark: sitePlan.selMark,
      span: Math.max(vb.w, vb.h) * 0.75,
    }),
    sel = items.find((x) => x.r.id === sitePlan.sel);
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
  const actions = sel
    ? '<button type="button" class="cursor-interaction" data-sp-rotate>↻ Tourner</button>' +
      '<button type="button" class="cursor-interaction" data-sp-flip>⇄ Retourner</button>' +
      '<button type="button" class="primary cursor-interaction" data-sp-open="' +
      esc(sel.r.id) +
      '">Ouvrir ' +
      esc(sel.r.name || 'la pièce') +
      ' ›</button>'
    : sitePlan.selMark !== null
      ? '<button type="button" class="cursor-interaction" data-sp-unmark>Retirer ce repère</button>'
      : '<p class="sp-hint">' +
        (sitePlan.arm
          ? 'Touchez le plan à l’endroit du ' +
            (sitePlan.arm === 'feu' ? 'départ du feu.' : 'départ des eaux.')
          : overlaps
            ? '⚠ Des pièces se chevauchent (en rouge) : touchez « 🧲 Ranger » ou faites-les glisser.'
            : 'Faites glisser les pièces au doigt. Deux doigts : zoom. Touchez une pièce pour la tourner ou l’ouvrir.') +
        '</p>';
  sitePlanDialog.innerHTML =
    '<div class="sp-head"><button type="button" class="cursor-interaction" data-sp-close aria-label="Fermer le plan d’ensemble">‹ Retour</button><div class="sp-title"><b>Plan d’ensemble</b><small>' +
    esc(placeLabel(b.floors, f, 'Niveau')) +
    ' · ' +
    items.length +
    ' pièce' +
    (items.length > 1 ? 's' : '') +
    '</small></div><button type="button" class="cursor-interaction" data-sp-fit title="Voir tout le plan">⤢ Tout voir</button></div>' +
    floors +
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
          v.icon +
          ' ' +
          esc(v.label) +
          '</button>',
      )
      .join('') +
    (sitePlan.undoTidy
      ? '<button type="button" class="sp-arm cursor-interaction" data-sp-untidy>↶ Annuler le rangement</button>'
      : '<button type="button" class="sp-arm cursor-interaction" data-sp-tidy title="Recolle les pièces placées à leurs voisines">🧲 Ranger</button>') +
    '</div><div class="sp-canvas' +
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
    '</svg></div><div class="sp-legend">' +
    legend +
    ((f.marks || []).length
      ? [...new Set(f.marks.map((m) => m.kind))]
          .map((k) => '<span>' + SP_MARK[k].icon + ' ' + esc(SP_MARK[k].label) + '</span>')
          .join('')
      : '') +
    '</div><div class="sp-actions">' +
    actions +
    '</div>';
}
function spSvg() {
  return sitePlanDialog.querySelector('.sp-svg');
}
function spPoint(e, matrix) {
  const svg = spSvg(),
    m = matrix || svg.getScreenCTM().inverse(),
    pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
  return { x: pt.x, y: pt.y };
}
function spSetViewBox() {
  const vb = sitePlan.vb;
  spSvg()?.setAttribute('viewBox', [vb.x, vb.y, vb.w, vb.h].map(spNum).join(' '));
}
function spZoom(factor, at) {
  const vb = sitePlan.vb,
    w = Math.min(200, Math.max(2, vb.w * factor)),
    k = w / vb.w;
  sitePlan.vb = { x: at.x - (at.x - vb.x) * k, y: at.y - (at.y - vb.y) * k, w, h: vb.h * k };
  spSetViewBox();
}
// Enregistre la place d'une pièce. Premier déplacement sur l'étage : les autres pièces gardent
// la place où elles étaient rangées (elles ne sautent pas ailleurs).
function spPlace(f, rid, place) {
  mutate(
    () => {
      for (const it of C.planLayout(f))
        if (!it.r.plan) it.r.plan = { x: spRound(it.x), y: spRound(it.y), rot: 0, flip: false };
      const r = f.rooms.find((x) => x.id === rid);
      if (r) r.plan = { ...r.plan, ...place };
      sitePlan.undoTidy = null;
    },
    () => {
      render();
      renderSitePlan();
    },
  );
}
// Aimant « mur contre mur » (AvG 19/12) : la pièce se colle à sa voisine en laissant l'épaisseur
// d'une cloison, ou s'aligne sur ses bords (coins alignés). Seulement si les pièces se font face.
function spMagnet(items, it, x, y, tol) {
  let bx = null,
    by = null;
  const g = SP_WALL;
  for (const o of items) {
    if (o.r.id === it.r.id) continue;
    const faceY = y < o.y + o.h + g + tol && y + it.h > o.y - g - tol,
      faceX = x < o.x + o.w + g + tol && x + it.w > o.x - g - tol;
    if (faceY)
      for (const c of [o.x - it.w - g, o.x + o.w + g, o.x, o.x + o.w - it.w])
        if (Math.abs(c - x) < tol && (bx === null || Math.abs(c - x) < Math.abs(bx - x))) bx = c;
    if (faceX)
      for (const c of [o.y - it.h - g, o.y + o.h + g, o.y, o.y + o.h - it.h])
        if (Math.abs(c - y) < tol && (by === null || Math.abs(c - y) < Math.abs(by - y))) by = c;
  }
  return { x: spRound(bx ?? x), y: spRound(by ?? y) };
}
// « Ranger » : recolle chaque pièce déjà placée à ses voisines (petits écarts de 40 cm au plus),
// en partant de la plus grande, et sort une pièce qui en chevauche une autre en la déplaçant le
// moins possible (cloison de 10 cm gardée). Rien d'enregistré pour les pièces jamais placées.
function spTidy(f) {
  const items = C.planLayout(f)
    .filter((x) => x.placed)
    .sort((a, b) => b.w * b.h - a.w * a.h);
  const done = [];
  const moves = new Map();
  const at = (it, x, y) => it.points.map(([px, py]) => [px - it.x + x, py - it.y + y]);
  const clash = (it, x, y, g) =>
    done.some((o) => o.fp.measured && it.fp.measured && spClash(o.points, at(it, x, y), g) > 0);
  for (const it of items) {
    if (done.length) {
      let { x, y } = spMagnet(done, it, it.x, it.y, 0.4);
      if (clash(it, x, y, 0)) {
        // Plus petit déplacement (pas de 5 cm, jusqu'à 3 m) qui ne touche plus aucune pièce.
        let best = null;
        for (let ring = 1; ring <= 60 && !best; ring++)
          for (let i = -ring; i <= ring; i++)
            for (let j = -ring; j <= ring; j++) {
              if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
              const cx = spRound(it.x + i * SP_SNAP),
                cy = spRound(it.y + j * SP_SNAP),
                d = Math.hypot(i, j);
              if ((!best || d < best.d) && !clash(it, cx, cy, SP_WALL)) best = { x: cx, y: cy, d };
            }
        if (best) ({ x, y } = best);
      }
      moves.set(it.r.id, { x, y });
      it.points = at(it, x, y);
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
    if ((f.marks || []).length >= C.MAX_PLAN_MARKS) {
      message('Pas plus de ' + C.MAX_PLAN_MARKS + ' repères par étage.', true);
      renderSitePlan();
      return;
    }
    mutate(
      () => {
        if (!f.marks) f.marks = [];
        f.marks.push({ x: spRound(pt.x), y: spRound(pt.y), kind });
        sitePlan.selMark = f.marks.length - 1;
        sitePlan.sel = null;
      },
      () => {
        render();
        renderSitePlan();
      },
    );
    spGesture = null;
    return;
  }
  if (markEl) {
    const i = Number(markEl.dataset.spMark);
    spGesture = {
      kind: 'mark',
      i,
      el: markEl,
      matrix,
      start: pt,
      orig: { ...f.marks[i] },
      moved: false,
    };
    return;
  }
  if (roomEl) {
    const items = C.planLayout(f),
      it = items.find((x) => x.r.id === roomEl.dataset.spRoom);
    if (!it) return;
    spGesture = {
      kind: 'room',
      it,
      items,
      el: roomEl,
      matrix,
      start: pt,
      pos: { x: it.x, y: it.y },
      moved: false,
    };
    return;
  }
  spGesture = { kind: 'pan', cx: e.clientX, cy: e.clientY, vb: { ...sitePlan.vb }, moved: false };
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
    if (Math.hypot(dx, dy) > 4) g.moved = true;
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
  if (g.kind === 'mark') {
    g.to = { x: spRound(g.orig.x + dx), y: spRound(g.orig.y + dy) };
    g.el.setAttribute('transform', 'translate(' + spNum(g.to.x) + ' ' + spNum(g.to.y) + ')');
    return;
  }
  const m = spMagnet(
    g.items,
    g.it,
    spRound(g.pos.x + dx),
    spRound(g.pos.y + dy),
    Math.max(0.15, px * 18),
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
  if (g.kind === 'pan') {
    if (!g.moved && (sitePlan.sel || sitePlan.selMark !== null)) {
      sitePlan.sel = null;
      sitePlan.selMark = null;
      renderSitePlan();
    }
    return;
  }
  if (g.kind === 'mark') {
    sitePlan.sel = null;
    sitePlan.selMark = g.i;
    if (g.moved && g.to)
      mutate(
        () => Object.assign(f.marks[g.i], g.to),
        () => {
          render();
          renderSitePlan();
        },
      );
    else renderSitePlan();
    return;
  }
  sitePlan.selMark = null;
  sitePlan.sel = g.it.r.id;
  if (g.moved && g.to)
    spPlace(f, g.it.r.id, { x: g.to.x, y: g.to.y, rot: g.it.rot, flip: g.it.flip });
  else renderSitePlan();
}
// Tourner / retourner autour du centre de la pièce.
function spTurn(turn, flip) {
  const f = spFloor(),
    it = C.planLayout(f).find((x) => x.r.id === sitePlan.sel);
  if (!it) return;
  const rot = (it.rot + turn) & 3,
    fl = flip ? !it.flip : it.flip,
    t = C.turnedFootprint(it.fp, rot, fl);
  spPlace(f, it.r.id, {
    x: spRound(it.x + it.w / 2 - t.w / 2),
    y: spRound(it.y + it.h / 2 - t.h / 2),
    rot,
    flip: fl,
  });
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
  if (d.spFit !== undefined) {
    spFit(f);
    renderSitePlan();
    return;
  }
  if (d.spFloor) {
    sitePlan = { ...sitePlan, fid: d.spFloor, sel: null, selMark: null, arm: null };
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
    renderSitePlan();
    return;
  }
  if (d.spTidy !== undefined) {
    const before = new Map(f.rooms.filter((r) => r.plan).map((r) => [r.id, { ...r.plan }])),
      moves = spTidy(f);
    if (!moves.size) {
      message('Placez d’abord quelques pièces : « Ranger » les recolle ensuite.', false);
      return;
    }
    mutate(
      () => {
        for (const r of f.rooms) if (moves.has(r.id)) r.plan = { ...r.plan, ...moves.get(r.id) };
        sitePlan.undoTidy = before;
      },
      () => {
        render();
        renderSitePlan();
      },
    );
    return;
  }
  if (d.spUntidy !== undefined) {
    const before = sitePlan.undoTidy;
    mutate(
      () => {
        for (const r of f.rooms) if (before?.has(r.id)) r.plan = before.get(r.id);
        sitePlan.undoTidy = null;
      },
      () => {
        render();
        renderSitePlan();
      },
    );
    return;
  }
  if (d.spRotate !== undefined) return spTurn(1, false);
  if (d.spFlip !== undefined) return spTurn(0, true);
  if (d.spUnmark !== undefined) {
    const i = sitePlan.selMark;
    sitePlan.selMark = null;
    mutate(
      () => {
        f.marks.splice(i, 1);
        if (!f.marks.length) delete f.marks;
      },
      () => {
        render();
        renderSitePlan();
      },
    );
    return;
  }
  if (d.spOpen) {
    const { b } = ctx();
    sitePlanDialog.close();
    navigate(b.id, f.id, d.spOpen);
  }
}
function setupSitePlan() {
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
    sitePlan = null;
    spGesture = null;
    spPointers.clear();
  });
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-site-plan]')) openSitePlan();
  });
}
