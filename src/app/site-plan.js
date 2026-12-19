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
// ni un mur. L'étiquette garde donc une marge = demi-mur + bande des cotes (clear), et rétrécit
// plutôt que de déborder.
function spLabel(pts, w, h, name, sub, fs, clear) {
  let best = [w / 2, h / 2],
    bestD = spInside(best, pts) ? spEdgeDistance(best, pts) : -1;
  if (bestD < Math.min(w, h) / 3)
    for (let i = 1; i < 20; i++)
      for (let j = 1; j < 20; j++) {
        const pt = [(w * i) / 20, (h * j) / 20];
        if (!spInside(pt, pts)) continue;
        const d = spEdgeDistance(pt, pts);
        if (d > bestD) {
          best = pt;
          bestD = d;
        }
      }
  const span = spSpan(best, pts) || { x: best[0], w },
    room = Math.max(0, span.w - 2 * clear),
    half = Math.max(0, bestD - clear),
    fit = (text, max) => Math.min(max, room / (0.62 * Math.max(2, text.length)));
  // Hauteur totale ≈ 1,15 × nom + 1,2 × surface ; elle doit tenir dans 2 × half.
  let nameFs = Math.min(fit(name, fs), sub ? fit(sub, fs) / 0.8 : fs),
    subFs = sub ? nameFs * 0.8 : 0;
  const height = nameFs * 1.15 + subFs * 1.2;
  if (height > 2 * half) {
    const k = (2 * half) / height;
    nameFs *= k;
    subFs *= k;
  }
  return { x: span.x, y: best[1], nameFs, subFs };
}
// Cotes de chaque mur, le long du mur et côté intérieur (comme le plan de la pièce dans le PDF).
function spCotes(pts, cfs, print, spans = []) {
  const out = [];
  if (pts.length > 24) return '';
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const sign = area > 0 ? 1 : -1;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length],
      len = Math.hypot(b[0] - a[0], b[1] - a[1]),
      label = fmt(len).replace(/,00$/, '');
    const need = 0.62 * cfs * (label.length + 1);
    // La cote se met au milieu du plus grand morceau de mur libre (pas sur une porte ou une
    // fenêtre ni sur le battant d'une porte) ; pas de place : pas de cote sur ce mur.
    const busy = spans
      .filter((o) => o.i === i)
      .map((o) => [o.start - 0.05, o.start + o.w + 0.05])
      .sort((x, y) => x[0] - y[0]);
    let free = [],
      at = 0;
    for (const [s0, s1] of busy) {
      if (s0 > at) free.push([at, s0]);
      at = Math.max(at, s1);
    }
    if (at < len) free.push([at, len]);
    free = free.filter(([s0, s1]) => s1 - s0 >= need);
    if (!free.length) continue;
    const [f0, f1] = free.reduce((x, y) => (y[1] - y[0] > x[1] - x[0] ? y : x)),
      t = (f0 + f1) / 2 / len;
    const nx = (-(b[1] - a[1]) / len) * sign,
      ny = ((b[0] - a[0]) / len) * sign,
      off = SP_WALL_DRAW / 2 + cfs * 0.75,
      mx = a[0] + (b[0] - a[0]) * t + nx * off,
      my = a[1] + (b[1] - a[1]) * t + ny * off;
    let ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    if (ang > 90) ang -= 180;
    if (ang < -90) ang += 180;
    out.push(
      '<text class="sp-cote" x="' +
        spNum(mx) +
        '" y="' +
        spNum(my + cfs * 0.35) +
        '" font-size="' +
        spNum(cfs) +
        '" text-anchor="middle" transform="rotate(' +
        spNum(ang) +
        ' ' +
        spNum(mx) +
        ' ' +
        spNum(my) +
        ')"' +
        (print ? ' fill="#4a5361"' : '') +
        '>' +
        esc(label) +
        '</text>',
    );
  }
  return out.join('');
}
const spIsWindow = (t) => /fen[eê]tre|baie|vasistas|velux|ch[aâ]ssis/i.test(t || '');
const spIsDoor = (t) => /porte|passage/i.test(t || '');
// Portes (avec le sens d'ouverture, vers l'intérieur de la pièce) et fenêtres, d'après les
// ouvertures relevées : mur, largeur, position (sinon centrée, ou réparties si plusieurs).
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
    const kind = spIsWindow(o.type) ? 'window' : spIsDoor(o.type) ? 'door' : 'gap';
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
function spOpenings(it, pts, print) {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const sign = area > 0 ? 1 : -1,
    gap = print ? '#ffffff' : 'var(--paper)',
    ink = print ? '#1f5fbf' : 'var(--brand)',
    out = [];
  for (const sp of spOpeningSpans(it, pts)) {
    const a = pts[sp.i],
      b = pts[(sp.i + 1) % pts.length],
      len = Math.hypot(b[0] - a[0], b[1] - a[1]),
      ux = (b[0] - a[0]) / len,
      uy = (b[1] - a[1]) / len,
      nx = -uy * sign,
      ny = ux * sign,
      w = sp.w,
      start = sp.start,
      window = sp.kind === 'window',
      door = sp.kind === 'door';
    {
      const p0 = [a[0] + ux * start, a[1] + uy * start],
        p1 = [p0[0] + ux * w, p0[1] + uy * w],
        t = SP_WALL_DRAW / 2 + 0.02,
        quad = [
          [p0[0] - nx * t, p0[1] - ny * t],
          [p1[0] - nx * t, p1[1] - ny * t],
          [p1[0] + nx * t, p1[1] + ny * t],
          [p0[0] + nx * t, p0[1] + ny * t],
        ];
      out.push(
        '<polygon points="' +
          quad.map((q) => spNum(q[0]) + ',' + spNum(q[1])).join(' ') +
          '" fill="' +
          gap +
          '"/>',
      );
      if (window)
        out.push(
          '<polygon points="' +
            [
              [p0[0] - nx * 0.06, p0[1] - ny * 0.06],
              [p1[0] - nx * 0.06, p1[1] - ny * 0.06],
              [p1[0] + nx * 0.06, p1[1] + ny * 0.06],
              [p0[0] + nx * 0.06, p0[1] + ny * 0.06],
            ]
              .map((q) => spNum(q[0]) + ',' + spNum(q[1]))
              .join(' ') +
            '" fill="none" stroke="' +
            ink +
            '" stroke-width="1.5" vector-effect="non-scaling-stroke"/><line x1="' +
            spNum(p0[0]) +
            '" y1="' +
            spNum(p0[1]) +
            '" x2="' +
            spNum(p1[0]) +
            '" y2="' +
            spNum(p1[1]) +
            '" stroke="' +
            ink +
            '" stroke-width="1.5" vector-effect="non-scaling-stroke"/>',
        );
      else if (door) {
        // Battant : charnière au début de l'ouverture, ouvert vers l'intérieur de la pièce.
        const leaf = [p0[0] + nx * w, p0[1] + ny * w],
          sweep = sign > 0 ? 1 : 0;
        out.push(
          '<path d="M' +
            spNum(p0[0]) +
            ' ' +
            spNum(p0[1]) +
            ' L' +
            spNum(leaf[0]) +
            ' ' +
            spNum(leaf[1]) +
            ' A' +
            spNum(w) +
            ' ' +
            spNum(w) +
            ' 0 0 ' +
            sweep +
            ' ' +
            spNum(p1[0]) +
            ' ' +
            spNum(p1[1]) +
            '" fill="none" stroke="' +
            ink +
            '" stroke-width="1.5" vector-effect="non-scaling-stroke"/>',
        );
      }
    }
  }
  return out.join('');
}
// Vides fermés à l'intérieur du logement (placard, gaine, pièce non mesurée) : hachurés
// « non relevé ». Les écarts ouverts vers l'extérieur et les petits trous ne comptent pas.
function spVoids(items, print) {
  const rooms = items.filter((x) => x.fp.measured);
  if (rooms.length < 2) return '';
  const bb = spBounds(rooms, []),
    c = 0.1,
    nx = Math.ceil(bb.w / c) + 2,
    ny = Math.ceil(bb.h / c) + 2;
  if (nx * ny > 90000) return '';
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
// cotes et noms, repères. Chaque élément d'une pièce porte data-sp-of pour suivre le glisser.
// print : couleurs fixes pour le PDF.
function sitePlanContent(f, opts = {}) {
  const items = C.planLayout(f),
    marks = f.marks || [],
    span = opts.span || Math.max(4, ...[spBounds(items, marks)].map((b) => Math.max(b.w, b.h))),
    fs = Math.max(0.2, Math.min(0.42, span / 32)),
    wallInk = opts.print ? '#5b6470' : 'var(--sp-wall)';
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
    openings.push(at(it, 'sp-open', spOpenings(it, pts, opts.print)));
    const name = r.name || 'Pièce',
      cfs = fs * 0.5;
    // Petite pièce : on garde le nom et la surface lisibles, quitte à ne pas écrire ses cotes.
    let cotes = it.fp.measured && r.shape !== 'stair',
      lb = spLabel(pts, it.w, it.h, name, sub, fs, SP_WALL_DRAW / 2 + (cotes ? cfs * 1.6 : 0.04));
    if (cotes && lb.nameFs < fs * 0.6) {
      cotes = false;
      lb = spLabel(pts, it.w, it.h, name, sub, fs, SP_WALL_DRAW / 2 + 0.04);
    }
    labels.push(
      at(
        it,
        'sp-label',
        (cotes ? spCotes(pts, cfs, opts.print, spOpeningSpans(it, pts)) : '') +
          '<text class="sp-name" x="' +
          spNum(lb.x) +
          '" y="' +
          spNum(lb.y + (sub ? -lb.subFs * 0.2 : lb.nameFs * 0.35)) +
          '" font-size="' +
          spNum(lb.nameFs) +
          '" text-anchor="middle"' +
          (opts.print ? ' fill="#14181f"' : '') +
          '>' +
          esc(name) +
          '</text>' +
          (sub
            ? '<text class="sp-sub" x="' +
              spNum(lb.x) +
              '" y="' +
              spNum(lb.y + lb.nameFs * 0.15 + lb.subFs * 0.95) +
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
  const hatch =
    '<defs><pattern id="sp-hatch' +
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
      spVoids(items, opts.print).replace(
        /url\(#sp-hatch\)/g,
        opts.print ? 'url(#sp-hatch-p)' : 'url(#sp-hatch)',
      ) +
      '<g class="sp-layer-rooms">' +
      rooms.join('') +
      '</g><g class="sp-layer-open">' +
      openings.join('') +
      '</g><g class="sp-layer-labels">' +
      labels.join('') +
      '</g>' +
      markOut.join(''),
    items,
  };
}

// Page du rapport PDF : un plan par étage dont le plan a été utilisé (pièce placée ou repère).
function sitePlanUsed(f) {
  return (f.marks || []).length > 0 || f.rooms.some((r) => r.plan);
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
          '</h1><span class="rp-muted">assemblé à partir des relevés de chaque pièce · échelle approximative</span></header>' +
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
          kinds
            .map((k) => '<span>' + SP_MARK[k].icon + ' ' + esc(SP_MARK[k].label) + '</span>')
            .join('') +
          '</div></section>',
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
    { svg, items } = sitePlanContent(f, {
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
    sitePlan.mode === 'progress'
      ? '<span><i class="p-done"></i>Mesurée</span><span><i class="p-todo"></i>À relever</span>'
      : C.ENFUMAGE.map((l, i) => '<span class="s' + i + '"><i></i>' + esc(l) + '</span>').join('') +
        '<span class="sx"><i></i>Non renseigné</span>';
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
// en partant de la plus grande. Rien d'enregistré pour les pièces jamais placées.
function spTidy(f) {
  const items = C.planLayout(f)
    .filter((x) => x.placed)
    .sort((a, b) => b.w * b.h - a.w * a.h);
  const done = [];
  const moves = new Map();
  for (const it of items) {
    if (done.length) {
      const m = spMagnet(done, it, it.x, it.y, 0.4);
      it.x = m.x;
      it.y = m.y;
      moves.set(it.r.id, m);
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
