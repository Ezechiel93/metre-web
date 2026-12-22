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
function pcOpenings(items) {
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
      if (!mine.length) continue;
      done.add(o);
      const pre = pcPrefix(o),
        ref = pre + ++count[pre],
        twin = pre === 'P' && (o.qty || 1) === 1 ? spOpTwin(items, it, o) : null;
      if (twin && done.has(twin.o)) continue;
      const qty = Math.max(1, Math.min(10, o.qty || 1)),
        dims = (a, b) =>
          Number.isFinite(b) && Math.abs(a - b) > 0.005 ? fmt(a) + ' / ' + fmt(b) : fmt(a);
      if (twin) {
        done.add(twin.o);
        const g2 = spOpeningGeo(twin.it, twin.it.points).find((g) => g.o === twin.o),
          w = dims(o.width, twin.o.width),
          h = dims(o.height, twin.o.height),
          differs = w.includes('/') || h.includes('/');
        tags.push(
          { ref: ref + 'a', g: mine[0], kind: 'door' },
          { ref: ref + 'b', g: g2, kind: 'door' },
        );
        entries.push({
          ref,
          kind: 'door',
          title: roomName(it) + ' / ' + roomName(twin.it) + ' · 2 faces',
          dims: w + ' × ' + h + ' m' + (differs ? '*' : ''),
          faces:
            ref +
            'a : ' +
            roomName(it).toLowerCase() +
            ' ' +
            letter(o) +
            ' / ' +
            ref +
            'b : ' +
            roomName(twin.it).toLowerCase() +
            ' ' +
            letter(twin.o),
          note: differs
            ? ref +
              ' : ' +
              (h.includes('/')
                ? 'hauteur ' +
                  pcLen(o.height) +
                  ' côté ' +
                  roomName(it).toLowerCase() +
                  ', ' +
                  pcLen(twin.o.height) +
                  ' côté ' +
                  roomName(twin.it).toLowerCase()
                : 'largeur ' +
                  pcLen(o.width) +
                  ' côté ' +
                  roomName(it).toLowerCase() +
                  ', ' +
                  pcLen(twin.o.width) +
                  ' côté ' +
                  roomName(twin.it).toLowerCase()) +
              ' selon les fiches. À confirmer.'
            : '',
        });
        continue;
      }
      for (const g of mine) tags.push({ ref, g, kind: g.kind });
      entries.push({
        ref,
        kind: pre === 'P' ? 'door' : 'window',
        title:
          (o.type || 'Ouverture') +
          ' ' +
          roomName(it).toLowerCase() +
          (pre === 'P' ? ' · 1 face' : '') +
          (qty > 1 ? ' · ×' + qty : ''),
        dims: fmt(o.width) + ' × ' + (Number.isFinite(o.height) ? fmt(o.height) : '—') + ' m',
        faces: roomName(it).toLowerCase() + ' ' + letter(o),
        note: '',
      });
    }
  }
  return { entries, tags };
}
// Coupe un texte en lignes qui tiennent dans width (pixels).
function pcWrap(c, text, width) {
  const out = [];
  let line = '';
  for (const word of String(text).split(/\s+/)) {
    const next = line ? line + ' ' + word : word;
    if (line && c.measureText(next).width > width) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}
const pcHit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];

// Dessine le plan coté d'un étage sur un canevas ; renvoie le canevas (null si rien à dessiner).
function planCoteCanvas(p, b, f) {
  const all = C.planLayout(f),
    items = all.filter((x) => x.fp.measured || x.r.shape === 'stair');
  if (!items.some((x) => x.fp.measured)) return null;
  const mission = C.missionOf(p),
    appel = C.appelOf(p),
    marks = f.marks || [],
    grid = spGrid(
      items.map((x) => (x.r.shape === 'stair' ? { ...x, fp: { ...x.fp, measured: true } } : x)),
    ),
    bb = spBounds(items, []),
    // Portrait ou paysage : celui où le plan est le plus grand (colonne de droite déduite).
    fitK = (w, h, side) =>
      Math.min(
        (w - 96 - side - 40 - 180) / Math.max(1, bb.w),
        (h - 150 - 84 - 180) / Math.max(1, bb.h),
      ),
    land = fitK(2000, 1414, 600) > fitK(1414, 2000, 520) * 1.05,
    W = land ? 2000 : 1414,
    H = land ? 1414 : 2000,
    cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d'),
    font = (size, weight = 400, style = '') =>
      (c.font = style + ' ' + weight + ' ' + size + 'px ' + PC_FONT),
    M = 48,
    sideW0 = land ? 600 : 520,
    headH = 150,
    footH = 64,
    gap = 40,
    { entries, tags } = pcOpenings(items),
    notes = entries.filter((e) => e.note);
  let sideW = sideW0;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, W, H);
  c.textBaseline = 'alphabetic';

  // ── Bandeau titre ──
  c.fillStyle = PC_INK.navy;
  c.fillRect(0, 0, W, headH);
  c.fillStyle = '#3aa0d8';
  c.fillRect(M - 18, 30, 8, headH - 60);
  c.fillStyle = '#ffffff';
  font(46, 800);
  c.fillText('PLAN D’ENSEMBLE COTÉ', M, 74);
  font(24);
  c.globalAlpha = 0.85;
  const who = [mission.client || p.name || 'Relevé', mission.adresse].filter(Boolean).join('  |  ');
  c.fillText(pcWrap(c, who, W - 2 * M)[0] || '', M, 110);
  c.globalAlpha = 0.7;
  font(20);
  const measured = items.filter((x) => x.fp.measured && x.r.shape !== 'stair'),
    level = placeLabel(b.floors, f, 'Niveau');
  c.fillText(
    [
      level,
      appel.rdv ? 'Visite du ' + rpDate(appel.rdv).replace(/ à .*$/, '') : '',
      'Relevé de ' + measured.length + ' pièce' + (measured.length > 1 ? 's' : ''),
    ]
      .filter(Boolean)
      .join(' · '),
    M,
    138,
  );
  c.globalAlpha = 1;

  // ── Colonne de droite : surface, pièces numérotées, ouvertures, notes, légende, échelle ──
  const rowH = 84,
    legendH = 150,
    scaleH = 80,
    top = headH + 36,
    bottom = H - footH - 20,
    surfH = 130;
  // Les pièces numérotées ne sont connues qu'après le placement des textes : on réserve large.
  const sideNeed = (n) => surfH + 30 + 46 + n * rowH + notes.length * 48 + legendH + scaleH + 60;
  // Tableau trop long pour la colonne : en paysage, deux colonnes à droite ; en portrait, sous le plan.
  let twoCols = false;
  if (top + sideNeed(entries.length) > bottom && land) {
    twoCols = true;
    sideW = 820;
  }
  const below = !twoCols && top + sideNeed(entries.length) > bottom;
  const belowRows = below ? Math.ceil(entries.length / 2) : 0,
    belowH = below ? 50 + belowRows * rowH + notes.length * 34 + 10 : 0;
  const area = {
    x: M,
    y: top,
    w: W - 2 * M - sideW - gap,
    h: bottom - top - belowH,
  };

  // ── Échelle du plan ──
  const pad = 90,
    k = Math.min(
      160,
      (area.w - 2 * pad) / Math.max(1, bb.w),
      (area.h - 2 * pad) / Math.max(1, bb.h),
    ),
    ox = area.x + pad + (area.w - 2 * pad - bb.w * k) / 2 - bb.x * k,
    oy = area.y + pad - bb.y * k,
    X = (x) => ox + x * k,
    Y = (y) => oy + y * k;
  const poly = (pts) => {
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y))));
    c.closePath();
  };
  // Pièces : couleur d'enfumage, murs bleu nuit ; escalier hachuré violet.
  for (const it of items) {
    poly(it.points);
    if (it.r.shape === 'stair') {
      c.fillStyle = '#efe9fb';
      c.fill();
      c.save();
      c.clip();
      c.strokeStyle = PC_INK.stair;
      c.lineWidth = 2;
      const xs = it.points.map((q) => q[0]),
        ys = it.points.map((q) => q[1]);
      for (let y = Math.min(...ys); y < Math.max(...ys); y += 0.3) {
        c.beginPath();
        c.moveTo(X(Math.min(...xs)), Y(y));
        c.lineTo(X(Math.max(...xs)), Y(y));
        c.stroke();
      }
      c.restore();
      continue;
    }
    const s = spSmoke(it.r);
    c.fillStyle = s === null ? '#ffffff' : PC_SMOKE[s];
    c.fill();
  }
  c.lineJoin = 'miter';
  for (const it of items) {
    poly(it.points);
    c.strokeStyle = it.r.shape === 'stair' ? PC_INK.stair : PC_INK.navy;
    c.lineWidth = it.r.shape === 'stair' ? 4 : 7;
    c.stroke();
  }
  // Ouvertures : cadre orange (porte) ou trait bleu (fenêtre) dans l'épaisseur du mur.
  // Porte commune : un seul cadre, d'une face à l'autre de la cloison.
  const shared = sdDrawn(items),
    px = X(1) - X(0);
  for (const it of items) {
    if (!it.fp.measured) continue;
    for (const g of spOpeningGeo(it, it.points)) {
      if (shared.skip.has(g.o)) continue;
      const a = [X(g.p0[0]), Y(g.p0[1])],
        z = [X(g.p1[0]), Y(g.p1[1])],
        n = g.n,
        d = 7,
        far = d + (shared.frame.has(g.o) ? shared.frame.get(g.o) * px : 0);
      c.beginPath();
      c.moveTo(a[0] + n[0] * d, a[1] + n[1] * d);
      c.lineTo(z[0] + n[0] * d, z[1] + n[1] * d);
      c.lineTo(z[0] - n[0] * far, z[1] - n[1] * far);
      c.lineTo(a[0] - n[0] * far, a[1] - n[1] * far);
      c.closePath();
      c.fillStyle = '#ffffff';
      c.fill();
      c.lineWidth = 3;
      c.strokeStyle = g.kind === 'door' ? PC_INK.door : PC_INK.win;
      c.stroke();
      if (g.kind !== 'door') {
        c.beginPath();
        c.moveTo(a[0], a[1]);
        c.lineTo(z[0], z[1]);
        c.lineWidth = 3;
        c.stroke();
      }
    }
  }

  // ── Cotes extérieures : chaque mur qui donne dehors, à 40 px du mur ──
  const taken = [],
    sides = new Map();
  font(22, 700);
  for (const it of items) {
    if (!it.fp.measured) continue;
    const dirs = new Set();
    for (const e of spExterior(it, grid)) {
      const a = it.points[e.i],
        z = it.points[(e.i + 1) % it.points.length],
        L = Math.hypot(z[0] - a[0], z[1] - a[1]),
        out = e.segs.reduce((s, [t0, t1]) => s + t1 - t0, 0);
      if (!(L > 0.3) || out < L * 0.6) continue;
      dirs.add(Math.abs(e.u[0]) > Math.abs(e.u[1]) ? 'h' : 'v');
      const off = 46,
        A = [X(a[0]) + e.o[0] * off, Y(a[1]) + e.o[1] * off],
        Z = [X(z[0]) + e.o[0] * off, Y(z[1]) + e.o[1] * off];
      c.strokeStyle = '#555b63';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(A[0], A[1]);
      c.lineTo(Z[0], Z[1]);
      for (const P of [A, Z]) {
        c.moveTo(P[0] - 7, P[1] + 7);
        c.lineTo(P[0] + 7, P[1] - 7);
        c.moveTo(P[0] - e.o[0] * 30, P[1] - e.o[1] * 30);
        c.lineTo(P[0] + e.o[0] * 6, P[1] + e.o[1] * 6);
      }
      c.stroke();
      const mid = [(A[0] + Z[0]) / 2 + e.o[0] * 14, (A[1] + Z[1]) / 2 + e.o[1] * 14];
      let ang = Math.atan2(Z[1] - A[1], Z[0] - A[0]);
      if (ang > Math.PI / 2) ang -= Math.PI;
      if (ang < -Math.PI / 2) ang += Math.PI;
      c.save();
      c.translate(mid[0], mid[1]);
      c.rotate(ang);
      c.fillStyle = PC_INK.navy;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(pcLen(L), 0, 0);
      c.restore();
      const tw = c.measureText(pcLen(L)).width / 2 + 4,
        vert = Math.abs(Math.sin(ang)) > 0.7;
      taken.push(
        vert
          ? [mid[0] - 14, mid[1] - tw, mid[0] + 14, mid[1] + tw]
          : [mid[0] - tw, mid[1] - 14, mid[0] + tw, mid[1] + 14],
      );
    }
    sides.set(it, dirs);
  }
  c.textBaseline = 'alphabetic';

  // ── Textes des pièces : complet, réduit, sur une ligne, sinon un numéro ──
  const numbered = [],
    edge = (px, py, it) => spEdgeDistance([(px - ox) / k, (py - oy) / k], it.points) * k,
    fits = (it, box) =>
      [
        [box[0], box[1]],
        [box[2], box[1]],
        [box[0], box[3]],
        [box[2], box[3]],
        [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2],
      ].every(
        ([px, py]) => spInside([(px - ox) / k, (py - oy) / k], it.points) && edge(px, py, it) >= 14,
      );
  for (const it of items) {
    const r = it.r,
      stair = r.shape === 'stair',
      m = stair ? null : C.measure(r),
      smoke = spSmoke(r),
      mark = marks.find((mk) => spInside([mk.x, mk.y], it.points)),
      rect = ['rect', 'square'].includes(r.shape) && r.l > 0 && r.w > 0,
      dims =
        !stair && rect && (sides.get(it)?.size || 0) < 2 ? fmt(r.l) + ' × ' + fmt(r.w) + ' m' : '',
      name = (
        stair && /^cage d.escalier$/i.test(r.name || '') ? 'Escalier' : r.name || 'Pièce'
      ).toUpperCase(),
      m2 = m && Number.isFinite(m.area) ? fmt(m.area) + ' m²' : '',
      info = [
        r.h > 0 && !stair ? 'HSP ' + pcLen(r.h) : '',
        smoke !== null ? 'Enfumage ' + C.ENFUMAGE[smoke].toLowerCase() : '',
      ].filter(Boolean);
    const lb = spLabel(
        it.points.map(([x, y]) => [x - it.x, y - it.y]),
        it.w,
        it.h,
        name,
        '',
        0.3,
        0.2,
      ),
      cx = X(it.x + lb.x),
      cy = Y(it.y + lb.y);
    const full = (z) => [
        [name, 30 * z, 800, PC_INK.navy],

        ...(m2 ? [[m2, 28 * z, 800, PC_INK.navy]] : []),
        ...(dims ? [[dims, 19 * z, 400, PC_INK.sub]] : []),
        ...info.map((t) => [t, 19 * z, 400, PC_INK.sub]),
        ...(mark ? [[SP_MARK[mark.kind].label, 20 * z, 800, PC_INK.door]] : []),
      ],
      compact = (z) => [
        [name + (m2 ? ' · ' + m2 : ''), 22 * z, 800, PC_INK.navy],
        ...(info.length ? [[info.join(' · '), 15 * z, 400, PC_INK.sub]] : []),
      ];
    let placed = null;
    const tiny = [[name + (m2 ? ' · ' + m2 : ''), 17, 800, PC_INK.navy]];
    for (const lines of [full(1), full(0.82), full(0.68), compact(1), compact(0.8), tiny]) {
      const widths = lines.map(([t, s, w]) => (font(s, w), c.measureText(t).width)),
        hh = lines.reduce((s, l) => s + l[1] * 1.25, 0),
        ww = Math.max(...widths),
        box = [cx - ww / 2 - 4, cy - hh / 2 - 2, cx + ww / 2 + 4, cy + hh / 2 + 2];
      if (fits(it, box) && !taken.some((t) => pcHit(t, box))) {
        placed = { lines, box };
        break;
      }
    }
    if (!placed) {
      numbered.push({ it, n: numbered.length + 1, m2, info, mark });
      const box = [cx - 20, cy - 20, cx + 20, cy + 20];
      taken.push(box);
      c.fillStyle = PC_INK.navy;
      c.beginPath();
      c.arc(cx, cy, 19, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#ffffff';
      font(22, 800);
      c.textAlign = 'center';
      c.fillText(String(numbered.length), cx, cy + 8);
      c.textAlign = 'left';
      continue;
    }
    taken.push(placed.box);
    if (stair) {
      c.fillStyle = '#ffffff';
      c.fillRect(
        placed.box[0],
        placed.box[1],
        placed.box[2] - placed.box[0],
        placed.box[3] - placed.box[1],
      );
    }
    let y = placed.box[1] + 2;
    c.textAlign = 'center';
    for (const [t, s, w, col] of placed.lines) {
      y += s * 1.25;
      font(s, w);
      c.fillStyle = col;
      c.fillText(t, cx, y - s * 0.28);
    }
    c.textAlign = 'left';
  }

  // ── Repères des ouvertures (P1a, F2…), dans la pièce, contre le mur ──
  font(19, 800);
  for (const t of tags) {
    const g = t.g;
    if (!g) continue;
    const mx = X((g.p0[0] + g.p1[0]) / 2),
      my = Y((g.p0[1] + g.p1[1]) / 2),
      w = c.measureText(t.ref).width + 8,
      h = 22,
      along = Math.max(w, (g.w * k) / 2 + w / 2 + 6);
    const cands = [
      [mx + g.n[0] * 26, my + g.n[1] * 26],
      [mx + g.n[0] * 26 + g.u[0] * along, my + g.n[1] * 26 + g.u[1] * along],
      [mx + g.n[0] * 26 - g.u[0] * along, my + g.n[1] * 26 - g.u[1] * along],
      [mx - g.n[0] * 30, my - g.n[1] * 30],
    ].map(([x, y]) => [x - w / 2, y - h / 2, x + w / 2, y + h / 2]);
    const box = cands.find((bx) => !taken.some((o) => pcHit(o, bx))) || cands[0];
    taken.push(box);
    c.fillStyle = t.kind === 'door' ? PC_INK.door : PC_INK.win;
    c.textAlign = 'center';
    c.fillText(t.ref, (box[0] + box[2]) / 2, box[3] - 4);
    c.textAlign = 'left';
  }

  // ── Colonne (ou bas de page) : surface totale, pièces numérotées, ouvertures ──
  const sx = W - M - sideW;
  let y = top;
  c.fillStyle = '#eef1f4';
  c.fillRect(sx, y, sideW, surfH);
  c.fillStyle = PC_INK.sub;
  font(17, 700);
  c.fillText('SURFACE TOTALE RELEVÉE', sx + 20, y + 34);
  const total = measured.reduce((s, it) => {
    const m = C.measure(it.r);
    return s + (Number.isFinite(m.area) ? m.area : 0);
  }, 0);
  c.fillStyle = PC_INK.navy;
  font(48, 800);
  c.fillText(fmt(total) + ' m²', sx + 20, y + 88);
  c.fillStyle = PC_INK.sub;
  font(17);
  c.fillText(
    'Sols / ' + measured.length + ' pièce' + (measured.length > 1 ? 's' : '') + ' uniquement',
    sx + 20,
    y + 114,
  );
  y += surfH + 30;
  const heading = (t, x, yy) => {
    c.fillStyle = PC_INK.navy;
    font(21, 800);
    c.fillText(t, x, yy);
    c.fillStyle = PC_INK.line;
    c.fillRect(x, yy + 12, below && t.startsWith('OUV') ? W - 2 * M : sideW, 2);
  };
  if (numbered.length) {
    heading('PIÈCES NUMÉROTÉES', sx, y);
    y += 40;
    for (const n of numbered) {
      c.fillStyle = PC_INK.navy;
      c.beginPath();
      c.arc(sx + 14, y - 7, 14, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#fff';
      font(16, 800);
      c.textAlign = 'center';
      c.fillText(String(n.n), sx + 14, y - 1);
      c.textAlign = 'left';
      c.fillStyle = PC_INK.text;
      font(18, 700);
      const line = [
        n.it.r.name || 'Pièce',
        n.m2,
        ...n.info,
        n.mark ? SP_MARK[n.mark.kind].label : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const parts = pcWrap(c, line, sideW - 44);
      parts.forEach((l, i) => c.fillText(l, sx + 40, y + i * 24));
      y += 20 + parts.length * 24;
    }
    y += 16;
  }
  const entry = (e, x, yy, width) => {
    c.fillStyle = e.kind === 'door' ? PC_INK.door : PC_INK.win;
    font(20, 800);
    c.fillText(e.ref, x, yy + 22);
    c.fillStyle = PC_INK.navy;
    font(19, 700);
    c.fillText(pcWrap(c, e.title, width - 70)[0] || '', x + 66, yy + 22);
    c.fillStyle = PC_INK.text;
    font(18);
    c.fillText(e.dims, x + 66, yy + 46);
    c.fillStyle = PC_INK.sub;
    font(15);
    c.fillText(pcWrap(c, e.faces, width - 70)[0] || '', x + 66, yy + 68);
    c.fillStyle = PC_INK.line;
    c.fillRect(x, yy + rowH - 4, width, 1);
  };
  if (entries.length) {
    if (!below) {
      heading('OUVERTURES / FACES', sx, y);
      y += 24;
      if (twoCols) {
        const cw = (sideW - 30) / 2;
        entries.forEach((e, i) =>
          entry(e, sx + (i % 2) * (cw + 30), y + Math.floor(i / 2) * rowH, cw),
        );
        y += Math.ceil(entries.length / 2) * rowH;
      } else
        for (const e of entries) {
          entry(e, sx, y, sideW);
          y += rowH;
        }
      c.fillStyle = PC_INK.sub;
      font(15);
      for (const n of notes) {
        const ls = pcWrap(c, '* ' + n.note, sideW);
        ls.forEach((l, i) => c.fillText(l, sx, y + 22 + i * 20));
        y += 12 + ls.length * 20;
      }
      y += 26;
    } else {
      let by = area.y + area.h + 10;
      heading('OUVERTURES / FACES', M, by);
      by += 24;
      const colW = (W - 2 * M - 40) / 2;
      entries.forEach((e, i) =>
        entry(e, M + (i % 2) * (colW + 40), by + Math.floor(i / 2) * rowH, colW),
      );
      by += belowRows * rowH;
      c.fillStyle = PC_INK.sub;
      font(15);
      for (const n of notes) {
        c.fillText(pcWrap(c, '* ' + n.note, W - 2 * M)[0], M, by + 22);
        by += 30;
      }
    }
  }
  // Légende
  heading('LÉGENDE', sx, y);
  y += 40;
  const keys = [];
  const levels = [...new Set(items.map((it) => spSmoke(it.r)).filter((s) => s !== null))].sort();
  for (const s of levels)
    keys.push(['box', PC_SMOKE[s], 'Enfumage ' + C.ENFUMAGE[s].toLowerCase()]);
  keys.push(['line', PC_INK.door, 'Porte'], ['line', PC_INK.win, 'Fenêtre / PF']);
  if (items.some((it) => it.r.shape === 'stair')) keys.push(['box', '#efe9fb', 'Escalier']);
  const colW = sideW / 2;
  keys.forEach(([kind, col, label], i) => {
    const kx = sx + (i % 2) * colW,
      ky = y + Math.floor(i / 2) * 32;
    if (kind === 'box') {
      c.fillStyle = col;
      c.fillRect(kx, ky - 16, 26, 18);
      c.strokeStyle = '#b8bec6';
      c.lineWidth = 1;
      c.strokeRect(kx, ky - 16, 26, 18);
    } else {
      c.fillStyle = col;
      c.fillRect(kx, ky - 9, 26, 4);
    }
    c.fillStyle = PC_INK.text;
    font(17);
    c.fillText(label, kx + 36, ky);
  });
  y += Math.ceil(keys.length / 2) * 32 + 24;
  // Barre d'échelle (AvG, modèle du 21/12) : longueur ronde, juste quelle que soit l'image.
  const unit = [0.5, 1, 2, 5, 10, 20].find((u) => u * k >= 90) || 20;
  c.fillStyle = PC_INK.navy;
  font(18, 700);
  c.fillText('Échelle', sx, y);
  y += 16;
  c.fillRect(sx, y, unit * k, 10);
  c.strokeStyle = PC_INK.navy;
  c.lineWidth = 2;
  c.strokeRect(sx + unit * k, y, unit * k, 10);
  font(15);
  c.fillStyle = PC_INK.text;
  c.fillText('0', sx, y + 32);
  c.fillText(String(unit).replace('.', ',') + ' m', sx + unit * k - 10, y + 32);
  c.fillText(String(unit * 2).replace('.', ',') + ' m', sx + 2 * unit * k - 18, y + 32);

  // ── Pied de page ──
  c.fillStyle = PC_INK.line;
  c.fillRect(M, H - footH, W - 2 * M, 2);
  c.fillStyle = PC_INK.sub;
  font(17);
  c.fillText(
    'Métré  |  Plan assemblé à partir des relevés, approximatif et non contractuel. Cotes en mètres.',
    M,
    H - footH + 36,
  );
  const now = new Date(),
    today =
      String(now.getDate()).padStart(2, '0') +
      '/' +
      String(now.getMonth() + 1).padStart(2, '0') +
      '/' +
      now.getFullYear();
  c.textAlign = 'right';
  c.fillText(today, W - M, H - footH + 36);
  c.textAlign = 'left';
  return cv;
}
// Image JPEG sous 1 Mo : qualité réduite pas à pas si besoin.
async function planCoteJpeg(cv) {
  for (const qlt of [0.9, 0.82, 0.74, 0.66, 0.58, 0.5, 0.4]) {
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', qlt));
    if (blob && (blob.size <= PC_MAX_BYTES || qlt === 0.4))
      return new Uint8Array(await blob.arrayBuffer());
  }
  return null;
}
// Étages exportables : plan d'ensemble utilisé (pièce placée ou repère) et une pièce mesurée.
function planCoteFloors(p) {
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
async function exportPlanCote() {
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
      url: URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })),
    });
  }
  if (!pcItems.length) return message('Image impossible à fabriquer.', true);
  pcRender();
  const dlg = q('#mw-pc-dialog');
  if (!dlg.open) dlg.showModal();
}
function setupPlanCote() {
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
    if (t.dataset.pcFloor) {
      pcCurrent = +t.dataset.pcFloor;
      pcRender();
    } else if (t.id === 'mw-pc-close') pcClose();
    else if (t.id === 'mw-pc-save') pcSave().catch((err) => message(err.message, true));
    else if (t.id === 'mw-pc-share') pcShare();
    else if (t.id === 'mw-pc-copy') pcCopy();
  });
}
