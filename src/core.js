/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
const MetreCore = (() => {
  const uid = () =>
    globalThis.crypto?.randomUUID?.() ||
    'm' + Date.now().toString(36) + Math.random().toString(36).slice(2);
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const zone = (support = 'BA13', finish = 'Peinture mate', treat = true, height = null) => ({
    id: uid(),
    support,
    finish,
    treat,
    height,
  });
  function room(name = 'Nouvelle pièce') {
    return {
      id: uid(),
      name,
      type: 'Salon / séjour',
      shape: 'rect',
      l: 0,
      w: 0,
      h: 0,
      cx: 0,
      cy: 0,
      deduct: true,
      openings: [],
      surfaces: { floor: { zones: [zone('Chape ciment', 'Lino')] }, ceiling: { zones: [zone()] } },
    };
  }
  // Bâtiment et étage sans nom par défaut : AvG les précise s'il le veut (pas de préremplissage).
  function floor(name = '') {
    return { id: uid(), name, rooms: [room('Pièce 1')] };
  }
  function building(name = '') {
    return { id: uid(), name, floors: [floor()] };
  }
  function project(name = 'Mon relevé') {
    return {
      schema: 2,
      id: uid(),
      name,
      buildings: [building()],
      updatedAt: new Date().toISOString(),
    };
  }
  const wallKey = (i) => 'wall' + String.fromCharCode(65 + i);
  function lWallValues(r) {
    if (Array.isArray(r.lWalls)) return r.lWalls;
    // Arrondi au dixième de millimètre : 2,8 − 0,76 donnait 2,0399999999999996 dans le champ.
    const moins = (a, b) => Math.max(0, Math.round((a - b) * 10000) / 10000);
    return [r.l, moins(r.w, r.cy), r.cx, r.cy, moins(r.l, r.cx), r.w];
  }
  function quadMode(r) {
    return ['rect', 'square'].includes(r.shape) && r.quadByWalls === true;
  }
  function measureSignature(r) {
    return JSON.stringify(
      r.shape === 'free'
        ? [r.free, r.h]
        : quadMode(r)
          ? [r.shape, r.quadWalls, r.h]
          : [r.lWalls, r.h],
    );
  }
  function lGeometry(r) {
    const lengths = lWallValues(r),
      [a, b, c, d, e, f] = lengths,
      h = r.h;
    if (lengths.length !== 6 || !lengths.every((v) => Number.isFinite(v) && v > 0 && v <= 100000))
      return { error: 'Renseignez les six longueurs des murs A à F.' };
    const errors = [],
      format = (n) => n.toLocaleString('fr-FR', { maximumFractionDigits: 4 });
    if (Math.abs(a - c - e) > 1e-8)
      errors.push(
        'Le mur A (' + format(a) + ' m) doit être égal à C + E (' + format(c + e) + ' m).',
      );
    if (Math.abs(f - b - d) > 1e-8)
      errors.push(
        'Le mur F (' + format(f) + ' m) doit être égal à B + D (' + format(b + d) + ' m).',
      );

    if (!Number.isFinite(h) || h <= 0) return { error: 'Dimensions positives requises.' };
    const estimated = errors.length > 0 && r.measureConfirmation === measureSignature(r);
    const orientation = r.lOrientation || 0;
    const points = [
      [0, 0],
      [a, 0],
      [a, b],
      [e, b],
      [e, f],
      [0, f],
    ].map(([x, y]) => [orientation & 1 ? a - x : x, orientation & 2 ? f - y : y]);
    return {
      l: a,
      w: f,
      h,
      points,
      lengths: [...lengths],
      area: errors.length && !estimated ? null : e * f + c * b,
      estimated,
      warning: errors.length
        ? 'Écart de fermeture : ' +
          errors.join(' ') +
          (estimated
            ? ' Mesures validées ; sol et plafond estimés.'
            : ' Sol et plafond à confirmer.')
        : '',
      perimeter: lengths.reduce((sum, v) => sum + v, 0),
    };
  }
  function quadGeometry(r) {
    const lengths = r.quadWalls;
    if (
      !Array.isArray(lengths) ||
      lengths.length !== 4 ||
      !lengths.every((v) => Number.isFinite(v) && v > 0 && v <= 100000)
    )
      return { error: 'Renseignez les quatre longueurs des murs A à D.' };
    const [a, b, c, d] = lengths,
      h = r.h;
    if (!Number.isFinite(h) || h <= 0 || h > 100000)
      return { error: 'Dimensions positives requises.' };
    const mismatch = Math.abs(a - c) > 1e-8 || Math.abs(b - d) > 1e-8;
    const estimated = mismatch && r.measureConfirmation === measureSignature(r);
    return {
      l: (a + c) / 2,
      w: (b + d) / 2,
      h,
      points: [
        [0, 0],
        [a, 0],
        [a, b],
        [a - c, b],
      ],
      lengths: [...lengths],
      area: mismatch && !estimated ? null : (((a + c) / 2) * (b + d)) / 2,
      estimated,
      warning: mismatch
        ? 'Écart entre les murs opposés A / C ou B / D.' +
          (estimated
            ? ' Mesures validées ; sol et plafond estimés.'
            : ' Sol et plafond à confirmer.')
        : '',
      perimeter: a + b + c + d,
    };
  }
  const freeCross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const freeArea = (p) =>
    Math.abs(
      p.reduce((sum, a, i) => {
        const b = p[(i + 1) % p.length];
        return sum + a[0] * b[1] - b[0] * a[1];
      }, 0),
    ) / 2;
  const freeDistance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const freePair = (a, b) => [Math.min(a, b), Math.max(a, b)].join('-');
  function freeSimple(p) {
    const n = p.length;
    if (n < 3 || freeArea(p) < 1e-8) return false;
    const on = (a, b, c) =>
      Math.abs(freeCross(a, b, c)) < 1e-8 &&
      c[0] >= Math.min(a[0], b[0]) - 1e-8 &&
      c[0] <= Math.max(a[0], b[0]) + 1e-8 &&
      c[1] >= Math.min(a[1], b[1]) - 1e-8 &&
      c[1] <= Math.max(a[1], b[1]) + 1e-8;
    for (let i = 0; i < n; i++) {
      if (freeDistance(p[i], p[(i + 1) % n]) < 1e-7) return false;
      for (let j = i + 1; j < n; j++) {
        if (j === (i + 1) % n || i === (j + 1) % n) continue;
        const a = p[i],
          b = p[(i + 1) % n],
          c = p[j],
          d = p[(j + 1) % n];
        if (
          (freeCross(a, b, c) * freeCross(a, b, d) < 0 &&
            freeCross(c, d, a) * freeCross(c, d, b) < 0) ||
          on(a, b, c) ||
          on(a, b, d) ||
          on(c, d, a) ||
          on(c, d, b)
        )
          return false;
      }
    }
    return true;
  }
  // Croquis à main levée → contour propre : simplification du tracé, murs presque droits
  // redressés à l'horizontale/verticale (ou à 45°), contour fermé, calé sur la grille du
  // canevas. Renvoie null si le tracé ne donne pas un contour simple de 3 à 16 angles.
  function sketchPolygon(raw, box = { w: 600, h: 360, grid: 20 }) {
    const pts = (raw || []).filter((p) => Array.isArray(p) && p.every(Number.isFinite));
    if (pts.length < 6) return null;
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1]);
    const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    if (diag < 40) return null;
    const segDist = (p, a, b) => {
      const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
      if (!l2) return freeDistance(p, a);
      const t = Math.max(
        0,
        Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l2),
      );
      return freeDistance(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    };
    const rdp = (list, eps) => {
      if (list.length < 3) return list;
      let best = 0,
        index = 0;
      for (let i = 1; i < list.length - 1; i++) {
        const d = segDist(list[i], list[0], list.at(-1));
        if (d > best) [best, index] = [d, i];
      }
      if (best <= eps) return [list[0], list.at(-1)];
      return [...rdp(list.slice(0, index + 1), eps).slice(0, -1), ...rdp(list.slice(index), eps)];
    };
    // Le point le plus éloigné du départ sert de second point d'ancrage : un tracé fermé
    // est découpé en deux moitiés simplifiées séparément.
    let far = 0;
    pts.forEach((p, i) => {
      if (freeDistance(p, pts[0]) > freeDistance(pts[far], pts[0])) far = i;
    });
    const eps = Math.max(6, diag * 0.045);
    let poly = [
      ...rdp(pts.slice(0, far + 1), eps).slice(0, -1),
      ...rdp([...pts.slice(far), pts[0]], eps).slice(0, -1),
    ];
    const minEdge = diag * 0.07;
    const angleAt = (list, i) => {
      const a = list[(i - 1 + list.length) % list.length],
        b = list[i],
        c = list[(i + 1) % list.length];
      const u = Math.atan2(b[1] - a[1], b[0] - a[0]),
        v = Math.atan2(c[1] - b[1], c[0] - b[0]);
      let d = Math.abs(v - u) % (2 * Math.PI);
      return d > Math.PI ? 2 * Math.PI - d : d;
    };
    // Retire les angles quasi plats et les murs trop courts (tremblements, fermeture du tracé).
    for (let changed = true; changed && poly.length > 3;) {
      changed = false;
      for (let i = 0; i < poly.length && poly.length > 3; i++) {
        const next = poly[(i + 1) % poly.length];
        if (angleAt(poly, i) < (20 * Math.PI) / 180 || freeDistance(poly[i], next) < minEdge) {
          if (
            freeDistance(poly[i], next) < minEdge &&
            angleAt(poly, i) > angleAt(poly, (i + 1) % poly.length)
          )
            poly.splice((i + 1) % poly.length, 1);
          else poly.splice(i, 1);
          changed = true;
          break;
        }
      }
    }
    // Coin arrondi ou coupé par un tracé rapide : un petit pan entre deux murs presque
    // perpendiculaires est remplacé par l'angle droit qu'ils forment.
    const lineCut = (a, b, c, d) => {
      const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
      if (Math.abs(den) < 1e-9) return null;
      const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
      return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    };
    for (let changed = true; changed && poly.length > 3;) {
      changed = false;
      const n = poly.length;
      for (let i = 0; i < n; i++) {
        const p0 = poly[(i - 1 + n) % n],
          p1 = poly[i],
          p2 = poly[(i + 1) % n],
          p3 = poly[(i + 2) % n];
        const cut = freeDistance(p1, p2);
        if (cut > 0.18 * diag || cut > 0.5 * Math.min(freeDistance(p0, p1), freeDistance(p2, p3)))
          continue;
        const u = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]),
          v = Math.atan2(p3[1] - p2[1], p3[0] - p2[0]);
        let turn = Math.abs(v - u) % (2 * Math.PI);
        if (turn > Math.PI) turn = 2 * Math.PI - turn;
        if (Math.abs(turn - Math.PI / 2) > (25 * Math.PI) / 180) continue;
        const corner = lineCut(p0, p1, p2, p3);
        if (!corner || freeDistance(corner, p1) > 2 * cut + eps) continue;
        poly.splice(i, 1, corner);
        poly.splice((i + 1) % poly.length, 1);
        changed = true;
        break;
      }
    }
    if (poly.length < 3) return null;
    // Redressement : chaque mur devient une droite d'angle arrondi au quart de tour (±14°)
    // ou au huitième (±8°) ; les angles sont recalculés à l'intersection des murs voisins.
    const snapAngle = (t) => {
      const q = Math.round(t / (Math.PI / 2)) * (Math.PI / 2);
      if (Math.abs(t - q) <= (14 * Math.PI) / 180) return q;
      const e = Math.round(t / (Math.PI / 4)) * (Math.PI / 4);
      return Math.abs(t - e) <= (8 * Math.PI) / 180 ? e : t;
    };
    for (let pass = 0; pass < 20; pass++) {
      const n = poly.length;
      const lines = poly.map((a, i) => {
        const b = poly[(i + 1) % n];
        const t = snapAngle(Math.atan2(b[1] - a[1], b[0] - a[0]));
        return { d: [Math.cos(t), Math.sin(t)], m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
      });
      // Deux murs consécutifs devenus parallèles : on les fusionne.
      const parallel = lines.findIndex((l, i) => {
        const k = lines[(i + 1) % n];
        return Math.abs(l.d[0] * k.d[1] - l.d[1] * k.d[0]) < 1e-6;
      });
      if (parallel >= 0 && n > 3) {
        poly.splice((parallel + 1) % n, 1);
        continue;
      }
      if (parallel >= 0) return null;
      poly = lines.map((_, i) => {
        const a = lines[(i - 1 + n) % n],
          b = lines[i];
        const den = a.d[0] * b.d[1] - a.d[1] * b.d[0];
        const t = ((b.m[0] - a.m[0]) * b.d[1] - (b.m[1] - a.m[1]) * b.d[0]) / den;
        return [a.m[0] + t * a.d[0], a.m[1] + t * a.d[1]];
      });
      break;
    }
    if (poly.length > 16 || !poly.every((p) => p.every(Number.isFinite))) return null;
    // Mise à l'échelle dans le canevas puis calage sur la grille.
    const g = box.grid,
      px = poly.map((p) => p[0]),
      py = poly.map((p) => p[1]);
    const minX = Math.min(...px),
      minY = Math.min(...py),
      spanX = Math.max(...px) - minX || 1,
      spanY = Math.max(...py) - minY || 1;
    const k = Math.min((box.w - 4 * g) / spanX, (box.h - 4 * g) / spanY);
    const ox = (box.w - spanX * k) / 2,
      oy = (box.h - spanY * k) / 2;
    let out = poly.map((p) => [
      Math.round((ox + (p[0] - minX) * k) / g) * g,
      Math.round((oy + (p[1] - minY) * k) / g) * g,
    ]);
    out = out.filter((p, i) => {
      const b = out[(i + 1) % out.length];
      return p[0] !== b[0] || p[1] !== b[1];
    });
    out = out.filter(
      (p, i) =>
        Math.abs(freeCross(out[(i - 1 + out.length) % out.length], p, out[(i + 1) % out.length])) >
        1e-6,
    );
    if (out.length < 3 || out.length > 16 || !freeSimple(out)) return null;
    // Sens horaire à l'écran et premier angle en haut à gauche : murs A, B, C… dans l'ordre de lecture.
    const signed = out.reduce((s, a, i) => {
      const b = out[(i + 1) % out.length];
      return s + a[0] * b[1] - b[0] * a[1];
    }, 0);
    if (signed < 0) out.reverse();
    let start = 0;
    out.forEach((p, i) => {
      if (p[1] + p[0] * 0.01 < out[start][1] + out[start][0] * 0.01) start = i;
    });
    return [...out.slice(start), ...out.slice(0, start)];
  }
  function freeTriangles(points) {
    if (!freeSimple(points)) return [];
    const signed = points.reduce((s, a, i) => {
        const b = points[(i + 1) % points.length];
        return s + a[0] * b[1] - b[0] * a[1];
      }, 0),
      sign = Math.sign(signed);
    const remaining = points.map((_, i) => i),
      triangles = [];
    while (remaining.length > 3) {
      let found = false;
      for (let k = 0; k < remaining.length; k++) {
        const a = remaining[(k + remaining.length - 1) % remaining.length],
          b = remaining[k],
          c = remaining[(k + 1) % remaining.length];
        if (sign * freeCross(points[a], points[b], points[c]) < 1e-8) continue;
        if (
          remaining.some(
            (i) =>
              i !== a &&
              i !== b &&
              i !== c &&
              sign * freeCross(points[a], points[b], points[i]) >= -1e-8 &&
              sign * freeCross(points[b], points[c], points[i]) >= -1e-8 &&
              sign * freeCross(points[c], points[a], points[i]) >= -1e-8,
          )
        )
          continue;
        triangles.push([a, b, c]);
        remaining.splice(k, 1);
        found = true;
        break;
      }
      if (!found) return [];
    }
    triangles.push(remaining);
    return triangles;
  }
  function freeLayout(r) {
    const points = (r.free?.points || []).map((p) => [p.x, p.y]),
      triangles = freeTriangles(points),
      n = points.length;
    const edges = new Set(points.map((_, i) => freePair(i, (i + 1) % n))),
      diagonals = new Set();
    triangles.forEach((t) =>
      t.forEach((a, i) => {
        const key = freePair(a, t[(i + 1) % 3]);
        if (!edges.has(key)) diagonals.add(key);
      }),
    );
    return { points, triangles, diagonals: [...diagonals] };
  }
  function freeGeometry(r) {
    const data = r.free,
      n = data?.points?.length || 0;
    if (!data?.closed || n < 3)
      return { error: 'Placez au moins trois angles puis fermez le contour.' };
    const layout = freeLayout(r);
    if (layout.triangles.length !== n - 2)
      return {
        error: 'Le contour se croise ou comporte des angles confondus. Déplacez les points.',
      };
    const lengths = data.points.map((p) => p.length);
    if (
      !lengths.every((v) => Number.isFinite(v) && v > 0 && v <= 100000) ||
      !Number.isFinite(r.h) ||
      r.h <= 0 ||
      r.h > 100000
    )
      return { error: 'Renseignez la longueur de chaque mur et la hauteur.' };
    const distances = new Map(lengths.map((v, i) => [freePair(i, (i + 1) % n), v]));
    for (const key of layout.diagonals) {
      const v = data.diagonals?.[key];
      if (Number.isFinite(v) && v > 0) distances.set(key, v);
    }
    let points = null,
      area = null,
      estimated = false,
      warning = '';
    let complete = layout.diagonals.every((key) => distances.has(key));
    // Croquis à angles droits (murs horizontaux/verticaux, cas du tracé à main levée redressé) :
    // les longueurs suffisent, sans diagonales, si le contour se referme à 2 cm près.
    const sketch = layout.points;
    const ortho =
      !complete &&
      sketch.every((a, i) => {
        const b = sketch[(i + 1) % n];
        return Math.abs(a[0] - b[0]) < 1e-9 || Math.abs(a[1] - b[1]) < 1e-9;
      });
    if (ortho) {
      const walk = [[0, 0]];
      for (let i = 0; i < n - 1; i++) {
        const a = sketch[i],
          b = sketch[i + 1],
          d = freeDistance(a, b);
        const last = walk.at(-1);
        walk.push([
          last[0] + ((b[0] - a[0]) / d) * lengths[i],
          last[1] + ((b[1] - a[1]) / d) * lengths[i],
        ]);
      }
      const a = sketch[n - 1],
        d = freeDistance(a, sketch[0]),
        end = walk.at(-1),
        gap = Math.hypot(
          end[0] + ((sketch[0][0] - a[0]) / d) * lengths[n - 1],
          end[1] + ((sketch[0][1] - a[1]) / d) * lengths[n - 1],
        );
      if (gap <= 0.02 && freeSimple(walk)) {
        points = walk;
        area = freeArea(walk);
        complete = true;
        if (gap > 0.005)
          warning =
            'Contour refermé à ' + Math.round(gap * 100) + ' cm près : vérifiez les longueurs.';
      } else
        warning =
          'Les longueurs ne referment pas le contour (écart de ' +
          (Math.round(gap * 100) / 100).toLocaleString('fr-FR') +
          ' m). Vérifiez les murs opposés.';
    }
    if (points) {
      // Angles droits : déjà résolu.
    } else if (complete) {
      const placed = new Map(),
        pending = layout.triangles.map((t) => [...t]);
      let invalid = false;
      while (pending.length && !invalid) {
        const index = pending.findIndex(
          (t) => placed.size === 0 || t.filter((i) => placed.has(i)).length >= 2,
        );
        if (index < 0) {
          invalid = true;
          break;
        }
        const t = pending.splice(index, 1)[0],
          shared = t.filter((i) => placed.has(i));
        const a = shared[0] ?? t[0],
          b = shared[1] ?? t[1],
          c = t.find((i) => i !== a && i !== b);
        const ab = distances.get(freePair(a, b)),
          ac = distances.get(freePair(a, c)),
          bc = distances.get(freePair(b, c));
        if (
          ![ab, ac, bc].every((v) => v > 0) ||
          ab + ac <= bc + 1e-8 ||
          ab + bc <= ac + 1e-8 ||
          ac + bc <= ab + 1e-8
        ) {
          invalid = true;
          break;
        }
        if (!placed.size) {
          placed.set(a, [0, 0]);
          placed.set(b, [ab, 0]);
        }
        const pa = placed.get(a),
          pb = placed.get(b),
          dx = (pb[0] - pa[0]) / ab,
          dy = (pb[1] - pa[1]) / ab;
        const x = (ac * ac + ab * ab - bc * bc) / (2 * ab),
          y =
            Math.sqrt(Math.max(0, ac * ac - x * x)) *
            Math.sign(freeCross(layout.points[a], layout.points[b], layout.points[c]));
        placed.set(c, [pa[0] + dx * x - dy * y, pa[1] + dy * x + dx * y]);
      }
      if (!invalid) {
        const result = layout.points.map((_, i) => placed.get(i));
        if (result.every(Boolean) && freeSimple(result)) {
          points = result;
          area = freeArea(result);
        }
      }
      if (!points)
        warning = 'Diagonales et murs incompatibles avec le contour dessiné. Vérifiez les mesures.';
    } else if (!ortho)
      warning =
        'Diagonales manquantes : la surface exacte ne peut pas être déterminée avec les seules longueurs des murs.';
    if (!points) {
      // Fit measured distances, starting from the sketch. Unmeasured angles remain uncertain.
      const source = layout.points,
        perimeter = lengths.reduce((a, b) => a + b, 0),
        sketchPerimeter = source.reduce((s, p, i) => s + freeDistance(p, source[(i + 1) % n]), 0);
      const fit = source.map((p) => p.map((v) => (v * perimeter) / sketchPerimeter));
      for (let iteration = 0; iteration < 700; iteration++)
        for (const [key, target] of distances) {
          const [a, b] = key.split('-').map(Number),
            dx = fit[b][0] - fit[a][0],
            dy = fit[b][1] - fit[a][1],
            d = Math.hypot(dx, dy);
          if (d < 1e-10) continue;
          const change = ((d - target) / d) * 0.5;
          fit[a][0] += dx * change;
          fit[a][1] += dy * change;
          fit[b][0] -= dx * change;
          fit[b][1] -= dy * change;
        }
      const residual = Math.max(
        ...[...distances].map(([key, v]) => {
          const [a, b] = key.split('-').map(Number);
          return Math.abs(freeDistance(fit[a], fit[b]) - v);
        }),
      );
      if (freeSimple(fit) && residual < Math.max(1e-6, perimeter * 1e-7)) {
        points = fit;
        if (!complete && r.measureConfirmation === measureSignature(r)) {
          area = freeArea(fit);
          estimated = true;
          warning +=
            ' Estimation validée : angles guidés par le croquis, longueurs ajustées aux mesures.';
        }
      } else warning += ' Aucun contour compatible trouvé ; les murs restent calculés séparément.';
    }
    const resultPoints = points || layout.points,
      minX = Math.min(...resultPoints.map((p) => p[0])),
      minY = Math.min(...resultPoints.map((p) => p[1]));
    const normalized = resultPoints.map((p) => [p[0] - minX, p[1] - minY]);
    return {
      l: Math.max(...normalized.map((p) => p[0])),
      w: Math.max(...normalized.map((p) => p[1])),
      h: r.h,
      points: normalized,
      lengths,
      area,
      estimated,
      warning,
      freeExact: complete && area !== null && !estimated,
      freeFit: !!points,
      triangles: freeTriangles(normalized),
      perimeter: lengths.reduce((a, b) => a + b, 0),
    };
  }

  // 0.64.1 (AvG 22/12) : contour tel qu'on le DESSINE. Des murs mesurés un par un ne referment
  // jamais la pièce au centimètre près ; répartir l'écart dans les angles mettait les pièces en
  // L de travers. Ici les murs presque droits (d'après `guide`) redeviennent horizontaux ou
  // verticaux et l'écart est réparti sur les longueurs, au prorata (plus petit ajustement).
  // Dessin seulement : longueurs saisies, surfaces et périmètre ne changent pas.
  // Renvoie null si la pièce n'est pas à angles droits (elle garde alors son contour calculé).
  function squareOutline(guide, lengths, tolerance) {
    const n = guide.length,
      quarter = Math.PI / 2;
    let straight = 0;
    const dirs = guide.map((a, i) => {
      const b = guide[(i + 1) % n],
        t = Math.atan2(b[1] - a[1], b[0] - a[0]),
        k = Math.round(t / quarter);
      if (Math.abs(t - k * quarter) > tolerance) return [Math.cos(t), Math.sin(t)];
      straight += lengths[i];
      return [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ][k & 3];
    });
    const perimeter = lengths.reduce((a, b) => a + b, 0),
      square = straight > perimeter - 1e-9;
    if (straight < perimeter / 2) return null;
    // Moindres carrés pondérés : l = L × (1 − d·k), avec la somme des murs nulle.
    let xx = 0,
      xy = 0,
      yy = 0,
      gx = 0,
      gy = 0;
    dirs.forEach(([x, y], i) => {
      const v = lengths[i];
      xx += v * x * x;
      xy += v * x * y;
      yy += v * y * y;
      gx += v * x;
      gy += v * y;
    });
    const det = xx * yy - xy * xy;
    if (!(det > 1e-12)) return null;
    const kx = (gx * yy - gy * xy) / det,
      ky = (gy * xx - gx * xy) / det,
      ratio = dirs.map(([x, y]) => 1 - x * kx - y * ky);
    // Pan coupé mal orienté sur le croquis : ne pas étirer les murs pour le faire entrer.
    if (ratio.some((v) => !(v > 0) || (!square && Math.abs(v - 1) > 0.2))) return null;
    const out = [[0, 0]];
    for (let i = 0; i < n - 1; i++) {
      const [x, y] = out[i],
        v = lengths[i] * ratio[i];
      out.push([x + dirs[i][0] * v, y + dirs[i][1] * v]);
    }
    return freeSimple(out) ? out : null;
  }
  // Remet un contour mesuré (triangles) dans le sens du croquis, ses murs le plus possible à
  // l'horizontale et à la verticale : le calcul par triangles le pose sur un côté quelconque.
  function levelOutline(points, sketch, lengths) {
    let sin = 0,
      cos = 0,
      turnSin = 0,
      turnCos = 0;
    points.forEach((a, i) => {
      const j = (i + 1) % points.length,
        t = Math.atan2(points[j][1] - a[1], points[j][0] - a[0]),
        s = Math.atan2(sketch[j][1] - sketch[i][1], sketch[j][0] - sketch[i][0]);
      sin += lengths[i] * Math.sin(4 * t);
      cos += lengths[i] * Math.cos(4 * t);
      turnSin += lengths[i] * Math.sin(s - t);
      turnCos += lengths[i] * Math.cos(s - t);
    });
    const lean = -Math.atan2(sin, cos) / 4,
      quarter = Math.PI / 2,
      turn = lean + Math.round((Math.atan2(turnSin, turnCos) - lean) / quarter) * quarter,
      c = Math.cos(turn),
      d = Math.sin(turn);
    return points.map(([x, y]) => [x * c - y * d, x * d + y * c]);
  }
  // Contour à dessiner (plan d'ensemble, plan de la pièce, PDF) ; g = geometry(r).
  function drawnOutline(r, g = geometry(r)) {
    if (g.error || !Array.isArray(g.points)) return [];
    if (quadMode(r)) return rectPoints(g.l, g.w);
    if (r.shape !== 'free') return g.points;
    const sketch = r.free.points.map((p) => [p.x, p.y]),
      deg = Math.PI / 180;
    if (g.freeExact) {
      // Diagonales mesurées : seul un petit écart (8°) est redressé.
      const level = levelOutline(g.points, sketch, g.lengths);
      return squareOutline(level, g.lengths, 8 * deg) || g.points;
    }
    return squareOutline(sketch, g.lengths, 14 * deg) || g.points;
  }

  function geometry(r) {
    if (r.shape === 'free') return freeGeometry(r);
    if (r.shape === 'stair')
      return { l: 0, w: 0, h: 0, points: [], lengths: [], area: 0, perimeter: 0 };
    if (r.shape === 'facade') {
      if (![r.l, r.h].every((v) => Number.isFinite(v) && v > 0 && v <= 100000))
        return { error: 'Longueur et hauteur positives requises pour la façade.' };
      return { l: r.l, w: 0, h: r.h, points: [], lengths: [r.l], area: 0, perimeter: r.l };
    }
    if (quadMode(r)) return quadGeometry(r);
    if (r.shape === 'l' && Array.isArray(r.lWalls)) return lGeometry(r);
    const l = r.l,
      w = ['square', 'circle'].includes(r.shape) ? l : r.w,
      h = r.h;
    if (![l, w, h].every((x) => Number.isFinite(x) && x > 0))
      return { error: 'Dimensions positives requises.' };
    if (!['rect', 'square', 'circle', 'l'].includes(r.shape))
      return { error: 'Le dessin libre reste à concevoir.' };
    if (
      r.shape === 'l' &&
      (![r.cx, r.cy].every((x) => Number.isFinite(x) && x > 0) || r.cx >= l || r.cy >= w)
    )
      return { error: 'Le retrait doit être inférieur aux dimensions extérieures.' };
    const points =
      r.shape === 'circle'
        ? []
        : r.shape === 'l'
          ? [
              [0, 0],
              [l, 0],
              [l, w - r.cy],
              [l - r.cx, w - r.cy],
              [l - r.cx, w],
              [0, w],
            ]
          : [
              [0, 0],
              [l, 0],
              [l, w],
              [0, w],
            ];
    const lengths =
      r.shape === 'circle'
        ? [Math.PI * l]
        : points.map((p, i) =>
            Math.hypot(
              p[0] - points[(i + 1) % points.length][0],
              p[1] - points[(i + 1) % points.length][1],
            ),
          );
    const area =
      r.shape === 'circle' ? (Math.PI * l * l) / 4 : l * w - (r.shape === 'l' ? r.cx * r.cy : 0);
    return { l, w, h, points, lengths, area, perimeter: lengths.reduce((s, v) => s + v, 0) };
  }
  // ── 0.80.0 (AvG 27/12) : pièce sous le toit ─────────────────────────────────────────────
  // Pièce rectangulaire ou carrée : r.ceiling.roof = { type, side, low1, low2, flat, s1, s2 }.
  //   type : 'une' (une pente), 'deux' (deux pentes), 'plat' (deux pentes et un plat au milieu) ;
  //   side : mur d'où part la pente (0 = A … 3 = D), l'autre pente part du mur d'en face ;
  //   low1 / low2 : hauteur de ces deux murs (0 = le toit touche le sol), r.h = au plus haut ;
  //   flat : largeur du plat ; s1 / s2 : pentes mesurées au mètre (null = calculées).
  // Tout en découle : rampants, murs bas et pignons. Les pans calculés sont recopiés dans
  // r.ceiling.panels, dont les m² restent donc lisibles sans ces réglages.
  const ROOF_TYPES = ['une', 'deux', 'plat'];
  const wallLetter = (i) => String.fromCharCode(65 + (((i % 4) + 4) % 4));
  function roofOf(r) {
    return ['rect', 'square'].includes(r.shape) &&
      !quadMode(r) &&
      r.ceiling?.enabled &&
      r.ceiling.roof
      ? r.ceiling.roof
      : null;
  }
  const isLength = (v, min = 0) => Number.isFinite(v) && v >= min && v <= 100000;
  // Coupe de la pièce, du mur `side` au mur d'en face : points [distance, hauteur] du pignon,
  // largeur de chaque pan, et ce qui manque ou ne va pas.
  function roofShape(r) {
    const k = roofOf(r);
    if (!k) return null;
    const l = r.l,
      w = r.shape === 'square' ? r.l : r.w,
      one = k.type === 'une',
      names = [wallLetter(k.side), wallLetter(k.side + 2)],
      span = k.side % 2 ? l : w,
      depth = k.side % 2 ? w : l,
      issues = [],
      add = (key, message) => issues.push({ field: '#mw-roof-' + key, message }),
      out = { names, span, depth, issues, points: null, widths: null };
    if (!isLength(span, 1e-9) || !isLength(depth, 1e-9) || !isLength(r.h, 1e-9)) return out;
    const lows = one ? [k.low1] : [k.low1, k.low2];
    if (!one && !isLength(k.low1) && !isLength(k.low2))
      add('low1', 'Pièce sous le toit : hauteur des murs bas ' + names.join(' et ') + ' ?');
    else
      lows.forEach((v, i) => {
        const key = 'low' + (i + 1);
        if (!isLength(v)) add(key, 'Pièce sous le toit : hauteur du mur bas ' + names[i] + ' ?');
        else if (v >= r.h)
          add(key, 'Le mur bas ' + names[i] + ' doit être moins haut que le point le plus haut.');
      });
    const flat = k.type === 'plat' ? k.flat : 0;
    if (k.type === 'plat' && !isLength(flat, 1e-9))
      add('flat', 'Pièce sous le toit : largeur du plat ?');
    else if (flat >= span) add('flat', 'Le plat est plus large que la pièce.');
    if (issues.length) return out;
    const rises = lows.map((v) => r.h - v),
      slopes = [k.s1, one ? null : k.s2].slice(0, lows.length),
      room = span - flat;
    slopes.forEach((v, i) => {
      if (isLength(v, 1e-9) && v < rises[i] - 1e-8)
        add('s' + (i + 1), 'La pente ' + names[i] + ' est plus courte que la hauteur à monter.');
    });
    if (issues.length) return out;
    if (one) {
      out.points = [
        [0, lows[0]],
        [span, r.h],
      ];
      out.widths = [isLength(slopes[0], 1e-9) ? slopes[0] : Math.hypot(span, rises[0])];
      return out;
    }
    // Place du faîte : au milieu, sauf si une pente mesurée au mètre dit autre chose.
    const run = slopes.map((v, i) =>
      isLength(v, 1e-9) ? Math.sqrt(Math.max(0, v * v - rises[i] * rises[i])) : null,
    );
    let x1 = room / 2;
    if (run[0] !== null && run[1] !== null) {
      if (run[0] + run[1] > 0) x1 = (room * run[0]) / (run[0] + run[1]);
    } else if (run[0] !== null) x1 = run[0];
    else if (run[1] !== null) x1 = room - run[1];
    if (x1 < -1e-8 || x1 > room + 1e-8) {
      const i = run[0] !== null ? 0 : 1;
      add('s' + (i + 1), 'La pente ' + names[i] + ' est trop longue pour la largeur de la pièce.');
      return out;
    }
    x1 = Math.min(room, Math.max(0, x1));
    const runs = [x1, room - x1];
    out.points = [[0, lows[0]], [x1, r.h], ...(flat ? [[x1 + flat, r.h]] : []), [span, lows[1]]];
    out.widths = [
      ...runs.map((x, i) => (run[i] !== null ? slopes[i] : Math.hypot(x, rises[i]))),
      ...(flat ? [flat] : []),
    ];
    return out;
  }
  // Pans à jour des trois hauteurs (0 = pas encore connu). Leurs réglages de surface restent.
  function applyRoof(r) {
    const s = roofShape(r);
    if (!s) return;
    const type = r.ceiling.roof.type,
      want = [
        { key: 'ceiling1', name: s.names[0], kind: 'sloped' },
        ...(type === 'une' ? [] : [{ key: 'ceiling2', name: s.names[1], kind: 'sloped' }]),
        ...(type === 'plat' ? [{ key: 'ceiling3', name: 'plat', kind: 'horizontal' }] : []),
      ];
    r.ceiling.panels = want.map((p, i) => ({
      ...p,
      length: s.widths ? s.depth : 0,
      width: s.widths ? s.widths[i] : 0,
    }));
  }
  function roofProfile(r, key) {
    const s = roofShape(r);
    if (!s?.points) return null;
    const turn = (key.charCodeAt(4) - 65 - r.ceiling.roof.side + 4) % 4,
      flat = (h) => ({ start: h, end: h, max: h, sloped: false });
    if (turn === 0) return flat(s.points[0][1]);
    if (turn === 2) return flat(s.points[s.points.length - 1][1]);
    const points = turn === 1 ? s.points : [...s.points].reverse().map(([x, h]) => [s.span - x, h]);
    return {
      start: points[0][1],
      end: points[points.length - 1][1],
      max: Math.max(...points.map((p) => p[1])),
      sloped: false,
      points,
    };
  }
  // Fenêtres de toit : { id, pan, width, height, qty }, déduites de leur pan (0.80.0).
  const MAX_ROOF_WINDOWS = 50;
  const roofWindows = (r) => {
    const keys = ceilingPanels(r).map((p) => p.key);
    return keys.length ? (r.ceiling.windows || []).filter((x) => keys.includes(x.pan)) : [];
  };
  const windowReady = (x) => x.width > 0 && x.height > 0 && Number.isInteger(x.qty) && x.qty > 0;
  const windowArea = (x) => (windowReady(x) ? x.width * x.height * x.qty : 0);
  // Nom d'un pan : « Rampant A » (sous le toit) ou « Rampant · Pente gauche » (pan libre).
  function panelLabel(r, key) {
    const p = (r?.ceiling?.panels || []).find((x) => x.key === key);
    if (!p) return key === 'ceiling' ? 'Plafond' : 'Plafond · pan ' + String(key).slice(7);
    if (p.kind !== 'sloped')
      return p.name === 'plat' ? 'Plafond plat' : 'Plafond horizontal · ' + p.name;
    return /^[A-D]$/.test(p.name) ? 'Rampant ' + p.name : 'Rampant · ' + p.name;
  }
  // « Rampant A + Rampant C » → « Rampants A, C ». Les pans nommés à la main gardent leur libellé
  // d'avant (« Rampant · Pente gauche + … ») : le format des exports ne bouge pas.
  function joinCeilingNames(names) {
    const short = names.filter((n) => /^Rampant [A-D]$/.test(n)).map((n) => n.slice(8)),
      rest = names.filter((n) => !/^Rampant [A-D]$/.test(n));
    return [
      ...(short.length ? [(short.length > 1 ? 'Rampants ' : 'Rampant ') + short.join(', ')] : []),
      ...rest,
    ].join(' + ');
  }
  // Rappel non bloquant quand le plafond et les murs ne vont pas ensemble ('' = rien à dire).
  function ceilingWarning(r, m = measure(r)) {
    if (m.error || ['facade', 'stair'].includes(r.shape) || roofOf(r)) return '';
    if (!r.ceiling?.enabled)
      return m.ceilingArea === null && m.area !== null
        ? 'plafond à mesurer (murs de hauteurs différentes)'
        : '';
    if (m.ceilingArea === null) return '';
    const whole = r.ceiling.panels.reduce((a, p) => a + panelArea(p), 0);
    if (m.area !== null && whole < m.area * 0.98) return 'plafond plus petit que le sol';
    return r.shape !== 'circle' &&
      r.ceiling.panels.some((p) => p.kind === 'sloped') &&
      m.lengths.every((_, i) => {
        const p = wallProfile(r, wallKey(i));
        return !p.sloped && Math.abs(p.start - r.h) < 1e-8;
      })
      ? 'murs comptés à pleine hauteur malgré la pente'
      : '';
  }
  function ceilingPanels(r) {
    return r.shape !== 'facade' && r.ceiling?.enabled ? r.ceiling.panels : [];
  }
  function panelArea(p) {
    return [p.length, p.width].every((v) => Number.isFinite(v) && v > 0 && v <= 100000)
      ? p.length * p.width
      : null;
  }
  // Surface d'un pan, fenêtres de toit déduites.
  function panelNet(r, p) {
    const a = panelArea(p);
    if (a === null || !r.deduct) return a;
    return roofWindows(r)
      .filter((x) => x.pan === p.key)
      .reduce((sum, x) => sum - windowArea(x), a);
  }
  function ceilingKeys(r) {
    return r.ceiling?.enabled ? ceilingPanels(r).map((p) => p.key) : ['ceiling'];
  }
  function ceilingIssues(r) {
    if (r.shape === 'facade' || !r.ceiling?.enabled) return [];
    const roof = roofShape(r);
    if (roof) return roof.issues.map((x) => ({ step: 'geometry', ...x }));
    if (!r.ceiling.panels.length)
      return [
        {
          step: 'geometry',
          field: '#mw-ceiling-add',
          message: 'Ajoutez au moins un pan de plafond.',
        },
      ];
    return r.ceiling.panels.flatMap((p) =>
      panelArea(p) === null
        ? [
            {
              step: 'geometry',
              field: '#mw-pan-length-' + p.key,
              panel: p.key,
              message: p.name + ' : renseignez la longueur et la largeur réelle du pan.',
            },
          ]
        : [],
    );
  }
  function ensureSurfaces(r) {
    if (r.shape === 'stair') {
      stairMeasure(r);
      return;
    }
    const g = geometry(r);
    if (g.error) return;
    applyRoof(r);
    [
      ...(r.shape === 'facade' ? [] : ['floor', ...ceilingKeys(r)]),
      ...g.lengths.map((_, i) => wallKey(i)),
    ].forEach((k) => {
      // Nouveau rampant : même revêtement et même action que le plafond déjà réglé.
      if (!r.surfaces[k])
        r.surfaces[k] =
          roofOf(r) && k.startsWith('ceiling') && r.surfaces.ceiling
            ? { zones: r.surfaces.ceiling.zones.map((z) => ({ ...z, id: uid() })) }
            : { zones: [zone()] };
    });
  }
  function wallProfile(r, key) {
    if (r.shape === 'stair') {
      const h = stairWallHeight(r, key) || 0;
      return { start: h, end: h, max: h, sloped: false };
    }
    // Sous le toit, les hauteurs viennent de la pente ; à défaut (mesure manquante), r.h.
    if (roofOf(r)) {
      const h = r.h;
      return roofProfile(r, key) || { start: h, end: h, max: h, sloped: false };
    }
    const heights = r.shape === 'circle' ? [r.h, r.h] : r.wallHeights?.[key] || [r.h, r.h];
    return {
      start: heights[0],
      end: heights[1],
      max: Math.max(...heights),
      sloped: Math.abs(heights[0] - heights[1]) > 1e-8,
    };
  }
  // Surface d'un mur entre deux hauteurs. Pignon : somme de ses morceaux (profile.points).
  function wallBandArea(length, profile, bottom, top) {
    if (profile.points)
      return profile.points.slice(1).reduce((sum, [x, h], i) => {
        const [x0, h0] = profile.points[i];
        return sum + wallBandArea(x - x0, { start: h0, end: h, max: Math.max(h0, h) }, bottom, top);
      }, 0);
    const low = Math.min(profile.start, profile.end),
      high = profile.max;
    const below = (y) => {
      y = Math.max(0, y);
      if (y >= high) return (length * (low + high)) / 2;
      if (y <= low) return length * y;
      return length * (y - (y - low) ** 2 / (2 * (high - low)));
    };
    return below(top) - below(bottom);
  }
  // Largeur d'un pignon encore disponible à une hauteur donnée.
  function widthAt(points, y) {
    return points.slice(1).reduce((sum, [x, h], i) => {
      const [x0, h0] = points[i],
        low = Math.min(h0, h),
        high = Math.max(h0, h);
      if (high < y - 1e-8) return sum;
      return sum + (low >= y - 1e-8 ? x - x0 : ((x - x0) * (high - y)) / (high - low));
    }, 0);
  }
  function openingFits(r, o, length) {
    const p = wallProfile(r, o.wall);
    if (!length || o.width > length || o.bottom < 0) return false;
    // Pignon sous le toit : il suffit que l'ouverture tienne quelque part (rien à mesurer en plus).
    if (p.points)
      return (
        o.bottom + o.height <= p.max + 1e-8 &&
        widthAt(p.points, o.bottom + o.height) >= o.width - 1e-8
      );
    if (!p.sloped) return o.bottom + o.height <= p.max + 1e-8;
    const x = o.offset;
    if (!Number.isFinite(x) || x < 0 || x + o.width > length + 1e-8) return false;
    return (
      o.bottom + o.height <=
      Math.min(
        p.start + ((p.end - p.start) * x) / length,
        p.start + ((p.end - p.start) * (x + o.width)) / length,
      ) +
        1e-8
    );
  }
  const lowerFirst = (t) => (t ? t[0].toLowerCase() + t.slice(1) : t);
  // Saisie en centimètres par réflexe (« 60 » pour 60 cm) : si l'ouverture ne tient pas telle
  // quelle mais tient une fois les valeurs ≥ 10 divisées par 100, renvoie la version en mètres.
  function openingInCm(r, o, length) {
    if (openingFits(r, o, length)) return null;
    const keys = ['width', 'height', 'bottom', 'offset'].filter((k) => o[k] >= 10);
    if (!keys.length) return null;
    const fixed = { ...o };
    for (const k of keys) fixed[k] = Math.round(o[k]) / 100;
    return openingFits(r, fixed, length) ? { opening: fixed, keys } : null;
  }
  // Raison précise quand une ouverture ne tient pas dans son mur (null si elle tient).
  function openingFitIssue(r, o, length) {
    if (openingFits(r, o, length)) return null;
    const f = (v) => (Math.round(v * 100) / 100).toLocaleString('fr-FR') + ' m',
      wall = 'mur ' + o.wall.slice(4),
      p = wallProfile(r, o.wall);
    if (!length) return 'Le ' + wall + ' n’a pas encore de longueur.';
    if (o.width > length)
      return 'Largeur ' + f(o.width) + ' plus grande que le ' + wall + ' (' + f(length) + ').';
    if (o.bottom < 0) return 'La hauteur depuis le sol ne peut pas être négative.';
    if (p.points && o.bottom + o.height <= p.max + 1e-8)
      return (
        'À ' +
        f(o.bottom + o.height) +
        ' de haut, le ' +
        wall +
        ' ne fait plus que ' +
        f(widthAt(p.points, o.bottom + o.height)) +
        ' de large sous la pente.'
      );
    if (p.sloped && !(Number.isFinite(o.offset) && o.offset >= 0))
      return 'Renseignez la distance depuis le début du ' + wall + ' (mur en pente).';
    if (p.sloped && o.offset + o.width > length + 1e-8)
      return (
        'L’ouverture sort du ' +
        wall +
        ' : ' +
        f(o.offset) +
        ' + ' +
        f(o.width) +
        ' = ' +
        f(o.offset + o.width) +
        ' pour un mur de ' +
        f(length) +
        '.'
      );
    return (
      'Le haut de l’ouverture est à ' +
      f(o.bottom + o.height) +
      ' (' +
      f(o.bottom) +
      ' depuis le sol + ' +
      f(o.height) +
      ' de haut) : plus haut que le ' +
      wall +
      ' (' +
      f(p.sloped ? Math.min(p.start, p.end) : p.max) +
      (p.sloped ? ' au point le plus bas' : '') +
      ').'
    );
  }
  function profileIssues(r) {
    const g = geometry(r);
    if (g.error) return [];
    return g.lengths.flatMap((_, i) => {
      const key = wallKey(i),
        p = wallProfile(r, key);
      return roofOf(r) || [p.start, p.end].every((h) => Number.isFinite(h) && h > 0 && h <= 100000)
        ? []
        : [
            {
              step: 'geometry',
              field: '#mw-wall-height-start',
              message: 'Mur ' + key.slice(4) + ' : renseignez les deux hauteurs positives.',
              wall: key,
            },
          ];
    });
  }
  function openingArea(o) {
    return o.width * o.height * o.qty;
  }
  // ── 0.38.0 (AvG) : cage d'escalier ─────────────────────────────────────────────────────
  // Une seule « pièce » pour toute la cage, rangée par niveau (RDC, R+1…). Méthode d'AvG :
  // 1 marche = 1 m² de sol (réglable), même surface au plafond (sous-face), murs = longueur ×
  // hauteur prise au milieu du mur (rampant : surface exacte d'un trapèze), garde-corps et
  // main courante en ml. Chaque niveau a ses marches (volée vers le niveau du dessus), son
  // palier, ses murs, son enfumage et sa note. Rien d'obligatoire : un champ vide ne compte pas.
  // Clés des surfaces : floorS_<n> (marches), floorP_<n> (palier), ceilingS_<n> (sous-face),
  // ceilingP_<n> (plafond du palier), wallA_<n>… (murs) ; <n> = repère du niveau (lid).
  const STAIR_MODELS = ['upal', 'ubal', 'droit', 'quart', 'helico', 'libre', 'demi'],
    STAIR_LID = /^[a-z0-9]{2,12}$/,
    STAIR_KEY = /^(floor[SP]|ceiling[SP]|wall[A-P])_([a-z0-9]{2,12})$/,
    MAX_STAIR_LEVELS = 40,
    MAX_STAIR_WALLS = 16,
    MAX_STAIR_LANDINGS = 4,
    MAX_STAIR_OPENINGS = 12,
    STAIR_OPENING_TYPES = ['Porte palière', 'Porte', 'Fenêtre', 'Trappe / gaine', 'Autre'],
    RAIL_ACTIONS = ['Décontaminer', 'Déposer'],
    MAX_SKETCH = 200;
  const stairLid = () => 'n' + Math.random().toString(36).slice(2, 9);
  function stairLevel(name) {
    return {
      lid: stairLid(),
      name,
      steps: null,
      landings: [{ l: null, w: null }],
      walls: [
        { l: null, h: null },
        { l: null, h: null },
        { l: null, h: null },
      ],
      openings: [],
      guard: null,
      rail: null,
      // 0.77.0 : à faire sur le garde-corps et la main courante ('' = rien de noté).
      guardAction: '',
      railAction: '',
      smoke: null,
      note: '',
    };
  }
  // Nom du niveau au-dessus (RDC → R+1, R+3 → R+4, Sous-sol → RDC) ou en dessous, dans la même
  // écriture (« 3e étage » → « 4e étage », « Sous-sol » → « Sous-sol 2 »). null si le nom ne
  // dit pas l'étage.
  function stairNameStep(name, step) {
    const s = String(name || '').trim(),
      rank = levelRank(s);
    if (rank === null) return null;
    const to = rank + step,
      words = /[eé]tage|chauss/i.test(s);
    if (/^r ?-/i.test(s) && to < 0) return 'R-' + -to;
    if (to < 0) return to === -1 ? 'Sous-sol' : 'Sous-sol ' + -to;
    if (to === 0) return words ? 'Rez-de-chaussée' : 'RDC';
    return words ? (to === 1 ? '1er étage' : to + 'e étage') : 'R+' + to;
  }
  const stairNextName = (name, count) => stairNameStep(name, 1) || 'Niveau ' + (count + 1);
  const stairBelowName = (name) => stairNameStep(name, -1) || 'Niveau inférieur';
  function stairRoom(name = 'Cage d’escalier') {
    const r = room(name);
    const levels = [stairLevel('RDC'), stairLevel('R+1')];
    Object.assign(r, {
      type: 'Cage d’escalier',
      shape: 'stair',
      surfaces: {},
      stair: {
        model: 'upal',
        dir: 'up',
        perStep: 1,
        ceilingSame: true,
        current: levels[0].lid,
        levels,
        sketch: [],
      },
    });
    return r;
  }
  const okNum = (v) => Number.isFinite(v) && v > 0 && v <= 100000;
  const stairLetter = (i) => String.fromCharCode(65 + i);
  // Quantités d'un niveau (null = pas saisi).
  function stairLevelSums(s, lv) {
    const steps = Number.isInteger(lv.steps) && lv.steps > 0 ? lv.steps : null;
    const per = okNum(s.perStep) ? s.perStep : 1;
    const landing = (lv.landings || []).filter((x) => okNum(x.l) && okNum(x.w));
    // Ouvertures (porte palière, fenêtre…) : retirées du mur où elles sont, jamais en dessous de 0.
    const openings = (lv.openings || []).filter(
      (o) => okNum(o.w) && okNum(o.h) && Number.isInteger(o.wall) && o.wall >= 0,
    );
    const count = (o) => (Number.isInteger(o.n) && o.n > 0 ? o.n : 1),
      cut = (i) =>
        openings.filter((o) => o.wall === i).reduce((a, o) => a + count(o) * o.w * o.h, 0);
    const walls = (lv.walls || [])
      .map((w, i) => ({ ...w, letter: stairLetter(i), cut: cut(i) }))
      .filter((w) => okNum(w.l) && okNum(w.h));
    return {
      steps,
      stepArea: steps === null ? null : steps * per,
      landingArea: landing.length ? landing.reduce((a, x) => a + x.l * x.w, 0) : null,
      walls: walls.map((w) => ({ ...w, area: Math.max(0, w.l * w.h - w.cut) })),
      wallArea: walls.length ? walls.reduce((a, w) => a + Math.max(0, w.l * w.h - w.cut), 0) : null,
      openings: openings.map((o) => ({ ...o, n: count(o), letter: stairLetter(o.wall) })),
      // Toutes les ouvertures notées, même sans dimensions (elles comptent au devis).
      listed: (lv.openings || []).map((o) => ({
        ...o,
        n: count(o),
        letter: stairLetter(o.wall),
        sized: okNum(o.w) && okNum(o.h),
      })),
      guard: okNum(lv.guard) ? lv.guard : null,
      rail: okNum(lv.rail) ? lv.rail : null,
    };
  }
  // Volée relevée depuis un niveau : vers le niveau suivant dans le sens du relevé. Les marches
  // sont toujours rangées sur le niveau du bas de la volée (holder).
  function stairFlight(s, lv) {
    const i = s.levels.indexOf(lv);
    if (s.dir === 'down')
      return i > 0 ? { holder: s.levels[i - 1], from: lv, to: s.levels[i - 1] } : null;
    return i >= 0 && i < s.levels.length - 1 ? { holder: lv, from: lv, to: s.levels[i + 1] } : null;
  }
  // Ce qui reste à relever sur un niveau (jamais bloquant : simple repère « à relever »).
  // Un niveau sans palier (ligne supprimée) ou sans mur n'en attend pas.
  function stairLevelState(r, lv) {
    const s = r.stair,
      x = stairLevelSums(s, lv),
      flight = stairFlight(s, lv);
    const parts = [
      ...(flight ? [stairLevelSums(s, flight.holder).steps] : []),
      ...((lv.landings || []).length ? [x.landingArea] : []),
      ...((lv.walls || []).length ? [x.wallArea] : []),
    ];
    const filled = parts.filter((v) => v !== null).length;
    if (!filled && x.guard === null && x.rail === null && !Number.isInteger(lv.smoke))
      return 'vide';
    return filled >= parts.length ? 'fait' : 'en partie';
  }
  function stairRows(r) {
    const s = r.stair,
      rows = [];
    s.levels.forEach((lv, i) => {
      const x = stairLevelSums(s, lv),
        next = s.levels[i + 1],
        meta = { niveau: lv.name, lid: lv.lid };
      if (x.stepArea !== null)
        rows.push({
          key: 'floorS_' + lv.lid,
          label: lv.name + ' · Marches' + (next ? ' → ' + next.name : '') + ' (' + x.steps + ')',
          family: 'marches',
          area: x.stepArea,
          ...meta,
        });
      if (x.landingArea !== null)
        rows.push({
          key: 'floorP_' + lv.lid,
          label: lv.name + ' · Palier',
          family: 'paliers',
          area: x.landingArea,
          ...meta,
        });
      for (const w of x.walls)
        rows.push({
          key: 'wall' + w.letter + '_' + lv.lid,
          label: lv.name + ' · Mur ' + w.letter,
          family: 'murs',
          wall: true,
          length: w.l,
          height: w.h,
          cut: w.cut,
          letter: w.letter,
          ...meta,
        });
      if (s.ceilingSame !== false && x.stepArea !== null)
        rows.push({
          key: 'ceilingS_' + lv.lid,
          label: lv.name + ' · Sous-face des marches',
          family: 'sousface',
          area: x.stepArea,
          ...meta,
        });
      if (s.ceilingSame !== false && x.landingArea !== null)
        rows.push({
          key: 'ceilingP_' + lv.lid,
          label: lv.name + ' · Plafond du palier',
          family: 'plafondPaliers',
          area: x.landingArea,
          ...meta,
        });
    });
    return rows;
  }
  function stairWallHeight(r, key) {
    const k = STAIR_KEY.exec(key || '');
    if (!k || !/^wall/.test(k[1])) return null;
    const lv = r.stair?.levels.find((x) => x.lid === k[2]);
    const w = lv?.walls?.[k[1].charCodeAt(4) - 65];
    return w && okNum(w.h) ? w.h : null;
  }
  // ── 0.81.0 (AvG 28/12) : BPU IMH, décontamination comptée « vide pour plein » ──────────────
  // Les ouvertures ne sont pas retirées des surfaces à décontaminer ; elles le restent des
  // surfaces à déposer. `r.vpp` est déduit du BPU de la mission (applyBpu), jamais saisi.
  const bpuVpp = (p) => /\bimh\b/i.test(missionOf(p).bpu);
  function applyBpu(p) {
    const on = bpuVpp(p);
    for (const r of roomsIn(p)) {
      if (on) r.vpp = true;
      else delete r.vpp;
    }
    return p;
  }
  // Déduction retenue pour une zone : aucune si elle est à décontaminer sous ce BPU.
  const counted = (r, z, openings) => (r.vpp && z.treat && z.action !== 'deposer' ? 0 : openings);
  function stairMeasure(r) {
    const base = stairRows(r);
    for (const x of base)
      if (!r.surfaces[x.key])
        r.surfaces[x.key] = {
          // Murs et plafonds : mêmes valeurs par défaut qu'une pièce ; marches et paliers sans
          // revêtement (à préciser sur place : carrelage, bois, moquette…).
          zones: [/^floor/.test(x.key) ? zone('', '') : zone()],
        };
    const rows = base.map((x) => {
      const surface = r.surfaces[x.key];
      if (!x.wall) {
        const z = surface.zones[0];
        const out = { ...z, height: null, bottom: 0, gross: x.area, deduction: 0 };
        out.net = out.clear = x.area;
        Object.assign(out, { valid: true, problem: '', heightProblem: false });
        return {
          key: x.key,
          label: x.label,
          family: x.family,
          niveau: x.niveau,
          lid: x.lid,
          wall: false,
          length: null,
          profile: null,
          panel: undefined,
          gross: x.area,
          deduction: 0,
          net: x.area,
          clear: x.area,
          treated: z.treat ? x.area : 0,
          zones: [out],
        };
      }
      const profile = { start: x.height, end: x.height, max: x.height, sloped: false };
      let bottom = 0,
        left = x.cut || 0; // surface des ouvertures, retirée en partant du bas du mur
      const zones = surface.zones.map((z, zi) => {
        const height = zi === surface.zones.length - 1 ? profile.max - bottom : z.height;
        const ok = Number.isFinite(height) && height > 0;
        const gross = ok ? wallBandArea(x.length, profile, bottom, bottom + height) : 0;
        const openings = Math.min(gross, left),
          deduction = counted(r, z, openings);
        left -= openings;
        const res = {
          ...z,
          height,
          bottom,
          gross,
          deduction,
          net: gross - deduction,
          clear: gross - openings,
          valid: ok,
          problem: ok ? '' : 'hauteur des revêtements à revoir',
          heightProblem: !ok,
        };
        if (ok) bottom += height;
        return res;
      });
      return {
        key: x.key,
        label: x.label,
        family: 'murs',
        niveau: x.niveau,
        lid: x.lid,
        letter: x.letter,
        wall: true,
        length: x.length,
        profile,
        panel: undefined,
        gross: x.length * x.height,
        deduction: r.vpp
          ? zones.reduce((a, z) => a + z.deduction, 0)
          : Math.min(x.length * x.height, x.cut || 0),
        net: r.vpp
          ? zones.reduce((a, z) => a + z.net, 0)
          : Math.max(0, x.length * x.height - (x.cut || 0)),
        clear: Math.max(0, x.length * x.height - (x.cut || 0)),
        treated: zones.reduce((a, z) => a + (z.treat && z.valid ? z.net : 0), 0),
        zones,
      };
    });
    const sum = (fam) => {
      const list = rows.filter((x) => x.family === fam);
      return list.length ? list.reduce((a, x) => a + x.clear, 0) : 0;
    };
    const per = r.stair.levels.map((lv) => ({
      lid: lv.lid,
      name: lv.name,
      guardAction: lv.guardAction || '',
      railAction: lv.railAction || '',
      ...stairLevelSums(r.stair, lv),
    }));
    const steps = per.reduce((a, x) => a + (x.steps || 0), 0);
    const guard = per.reduce((a, x) => a + (x.guard || 0), 0),
      rail = per.reduce((a, x) => a + (x.rail || 0), 0);
    return {
      l: 0,
      w: 0,
      h: 0,
      points: [],
      lengths: [],
      perimeter: null,
      area: sum('marches') + sum('paliers'),
      ceilingArea: sum('sousface') + sum('plafondPaliers'),
      ceilingEstimated: false,
      estimated: false,
      warning: '',
      rows,
      issues: [],
      valid: true,
      wallGross: rows.filter((x) => x.wall).reduce((a, x) => a + x.gross, 0),
      wallNet: sum('murs'),
      treated: rows.reduce((a, x) => a + x.treated, 0),
      stair: {
        levels: per,
        steps,
        stepArea: sum('marches'),
        landingArea: sum('paliers'),
        underArea: sum('sousface'),
        landingCeilArea: sum('plafondPaliers'),
        wallArea: sum('murs'),
        guard,
        rail,
      },
    };
  }
  // Lecture d'une cage d'escalier importée (sauvegarde, reprise tablette → PC).
  function parseStair(v) {
    if (!v || typeof v !== 'object' || !Array.isArray(v.levels) || !v.levels.length)
      throw Error('Cage d’escalier invalide.');
    if (v.levels.length > MAX_STAIR_LEVELS) throw Error('Trop de niveaux dans la cage.');
    const n = (x) => (okNum(x) ? x : null);
    const seen = new Set();
    const levels = v.levels.map((lv) => {
      if (!lv || typeof lv !== 'object' || !STAIR_LID.test(lv.lid) || seen.has(lv.lid))
        throw Error('Niveau de la cage invalide.');
      seen.add(lv.lid);
      if (typeof lv.name !== 'string' || !lv.name.trim() || lv.name.length > 40)
        throw Error('Nom de niveau invalide.');
      const list = (a, max) => {
        if (a === undefined) return [];
        if (!Array.isArray(a) || a.length > max) throw Error('Mesures de la cage invalides.');
        return a;
      };
      return {
        lid: lv.lid,
        name: lv.name,
        steps: Number.isInteger(lv.steps) && lv.steps > 0 && lv.steps <= 10000 ? lv.steps : null,
        landings: list(lv.landings, MAX_STAIR_LANDINGS).map((x) => ({ l: n(x?.l), w: n(x?.w) })),
        walls: list(lv.walls, MAX_STAIR_WALLS).map((x) => ({ l: n(x?.l), h: n(x?.h) })),
        openings: list(lv.openings, MAX_STAIR_OPENINGS).map((o) => ({
          type: STAIR_OPENING_TYPES.includes(o?.type) ? o.type : 'Autre',
          wall: Number.isInteger(o?.wall) && o.wall >= 0 && o.wall < MAX_STAIR_WALLS ? o.wall : 0,
          n: Number.isInteger(o?.n) && o.n > 0 && o.n <= 100 ? o.n : 1,
          w: n(o?.w),
          h: n(o?.h),
        })),
        guard: n(lv.guard),
        rail: n(lv.rail),
        guardAction: RAIL_ACTIONS.includes(lv.guardAction) ? lv.guardAction : '',
        railAction: RAIL_ACTIONS.includes(lv.railAction) ? lv.railAction : '',
        smoke: Number.isInteger(lv.smoke) && lv.smoke >= 0 && lv.smoke <= 4 ? lv.smoke : null,
        note: typeof lv.note === 'string' ? noteText(lv.note) : '',
      };
    });
    const sketch = list2(v.sketch);
    function list2(a) {
      if (a === undefined) return [];
      if (!Array.isArray(a) || a.length > MAX_SKETCH) throw Error('Schéma invalide.');
      return a.map((st) => {
        if (!Array.isArray(st) || st.length > 800 || st.length % 2)
          throw Error('Trait du schéma invalide.');
        return st.map((c) => {
          if (typeof c !== 'number' || !Number.isFinite(c) || c < -50 || c > 1000)
            throw Error('Trait du schéma invalide.');
          return Math.round(c * 10) / 10;
        });
      });
    }
    return {
      model: STAIR_MODELS.includes(v.model) ? v.model : 'upal',
      dir: v.dir === 'down' ? 'down' : 'up',
      perStep: okNum(v.perStep) && v.perStep <= 100 ? v.perStep : 1,
      ceilingSame: v.ceilingSame !== false,
      current: seen.has(v.current) ? v.current : levels[0].lid,
      levels,
      sketch,
    };
  }
  function measure(r) {
    if (r.shape === 'stair') return stairMeasure(r);
    const g = geometry(r);
    if (g.error) return { error: g.error, rows: [] };
    const heightIssues = profileIssues(r);
    if (heightIssues.length) return { error: heightIssues[0].message, rows: [] };
    ensureSurfaces(r);
    const issues = ceilingIssues(r).map((i) => i.message);
    const panels = ceilingPanels(r);
    const ceilingArea =
      r.shape !== 'facade' && r.ceiling?.enabled
        ? panels.length
          ? sumKnown(panels.map((p) => panelNet(r, p)))
          : null
        : r.shape !== 'facade' &&
            g.lengths.some((_, i) => {
              const p = wallProfile(r, wallKey(i));
              return p.sloped || Math.abs(p.start - r.h) > 1e-8;
            })
          ? null
          : g.area;
    const keys = [
      ...(r.shape === 'facade' ? [] : ['floor', ...ceilingKeys(r)]),
      ...g.lengths.map((_, i) => wallKey(i)),
    ];
    const known = new Set(keys);
    for (const o of r.openings) {
      if (!known.has(o.wall)) issues.push('Ouverture sur un mur absent du plan.');
      const i = o.wall.charCodeAt(4) - 65;
      if (known.has(o.wall) && !openingFits(r, o, g.lengths[i]))
        issues.push(
          (o.type || 'Ouverture') +
            ' sur le mur ' +
            o.wall.slice(4) +
            ' : ' +
            lowerFirst(openingFitIssue(r, o, g.lengths[i])),
        );
    }
    const rows = keys.map((k) => {
      const wall = k.startsWith('wall'),
        i = wall ? k.charCodeAt(4) - 65 : -1;
      const panel = panels.find((p) => p.key === k);
      const surface = r.surfaces[k],
        length = wall ? g.lengths[i] : null;
      const profile = wall ? wallProfile(r, k) : null,
        horizontalArea = panel ? panelArea(panel) : k === 'ceiling' ? ceilingArea : g.area;
      const total = wall ? wallBandArea(length, profile, 0, profile.max) : horizontalArea;
      let bottom = 0;
      const zones = surface.zones.map((z, zi) => {
        const height = wall
          ? zi === surface.zones.length - 1
            ? profile.max - bottom
            : z.height
          : null;
        const gross = wall
          ? wallBandArea(length, profile, bottom, bottom + height)
          : horizontalArea;
        let deduction = 0;
        if (wall && r.deduct) {
          deduction = r.openings
            .filter((o) => o.wall === k)
            .reduce(
              (sum, o) =>
                sum +
                Math.max(
                  0,
                  Math.min(bottom + height, o.bottom + o.height) - Math.max(bottom, o.bottom),
                ) *
                  o.width *
                  o.qty,
              0,
            );
        }
        if (panel && gross !== null) deduction = gross - panelNet(r, panel);
        const pending = !wall && horizontalArea === null;
        // `clear` = surface sans les ouvertures (contrôles, dépose, « Murs nets ») ; `net` =
        // surface retenue pour les travaux (identique, sauf décontamination sous BPU IMH).
        const clear = pending ? null : gross - deduction,
          kept = pending ? deduction : counted(r, z, deduction),
          net = pending ? null : gross - kept,
          zero = (v) => (pending ? null : Math.abs(v) < 1e-8 ? 0 : v);
        // Mur bas à 0 : le toit touche le sol, ce mur n'existe pas (0 m²).
        const heightOk =
          !wall ||
          (Number.isFinite(height) &&
            (height > 0 || (profile.max === 0 && surface.zones.length === 1)));
        const valid = pending || (heightOk && clear >= -1e-8);
        // Cause précise, dite simplement (retour AvG : « Répartition ou déduction incompatible »
        // ne disait pas quoi corriger).
        const several = surface.zones.length > 1,
          nth = 'le revêtement n° ' + (zi + 1),
          m2 = (v) => (Math.round(v * 100) / 100).toLocaleString('fr-FR');
        const problem = valid
          ? ''
          : !heightOk
            ? zi < surface.zones.length - 1
              ? nth + ' (en partant du bas) n’a pas de hauteur'
              : 'les revêtements du dessous font déjà ' +
                m2(bottom) +
                ' m, plus que la hauteur du mur (' +
                m2(profile.max) +
                ' m)'
            : 'les ouvertures (' +
              m2(deduction) +
              ' m²) dépassent la surface ' +
              (several ? 'de ' + nth + ' (' : wall ? 'du mur (' : 'du rampant (') +
              m2(gross) +
              ' m²)';
        const result = {
          ...z,
          height,
          bottom,
          gross,
          deduction: kept,
          net: zero(net),
          clear: zero(clear),
          valid,
          problem,
          heightProblem: !heightOk,
        };
        if (wall) bottom += height;
        return result;
      });
      const bad = zones.find((z) => !z.valid);
      if (bad)
        issues.push(
          (wall ? 'Mur ' + k.slice(4) : panel ? panelLabel(r, k) : k) +
            ' : ' +
            (bad.problem || 'hauteurs des revêtements ou ouvertures à vérifier') +
            (bad.heightProblem
              ? '. Corrigez les hauteurs dans l’onglet Surfaces.'
              : '. Vérifiez la taille des ouvertures ou les hauteurs des revêtements.'),
        );
      return {
        key: k,
        label: panel
          ? panelLabel(r, k)
          : k === 'floor'
            ? g.estimated
              ? 'Sol (estimé)'
              : 'Sol'
            : k === 'ceiling'
              ? g.estimated
                ? 'Plafond (estimé)'
                : 'Plafond'
              : r.shape === 'circle'
                ? 'Paroi courbe A'
                : 'Mur ' + k.slice(4),
        wall,
        length,
        profile,
        panel,
        gross: total,
        deduction: zones.reduce((s, z) => s + z.deduction, 0),
        net: sumKnown(zones.map((z) => z.net)),
        clear: sumKnown(zones.map((z) => z.clear)),
        treated: sumKnown(zones.map((z) => (z.treat ? z.net : 0))),
        zones,
      };
    });
    const valid = issues.length === 0;
    return {
      ...g,
      ceilingArea,
      ceilingEstimated: !!g.estimated && !r.ceiling?.enabled,
      rows,
      issues: [...new Set(issues)],
      valid,
      wallGross: rows.filter((s) => s.wall).reduce((s, x) => s + x.gross, 0),
      wallNet: rows.filter((s) => s.wall).reduce((s, x) => s + x.clear, 0),
      treated: sumKnown(rows.map((x) => x.treated)),
    };
  }
  function roomsIn(item) {
    if (item.buildings) return item.buildings.flatMap(roomsIn);
    if (item.floors) return item.floors.flatMap(roomsIn);
    if (item.rooms) return item.rooms;
    return [item];
  }
  function sumKnown(values) {
    return values.some((v) => v === null) ? null : values.reduce((s, v) => s + (v || 0), 0);
  }
  function totals(item) {
    const all = roomsIn(item).map(measure);
    const valid = all.every((m) => !m.error && m.valid);
    return {
      valid,
      estimated: all.some((m) => m.estimated),
      ceilingEstimated: all.some((m) => m.ceilingEstimated),
      count: all.length,
      sol: sumKnown(all.map((m) => m.area)),
      plafond: sumKnown(all.map((m) => m.ceilingArea)),
      murs: all.reduce((s, m) => s + (m.wallNet || 0), 0),
      traite: sumKnown(all.map((m) => m.treated)),
    };
  }
  // 0.49.0 (AvG 19/12) : plan d'ensemble d'un étage. Chaque pièce garde sa place
  // r.plan = { x, y, rot, flip } en mètres (coin haut gauche de sa forme une fois retournée puis
  // tournée de rot × 90°). L'étage garde les départs de sinistre f.marks = [{ x, y, kind }].
  // Rien d'obligatoire : une pièce jamais placée est rangée automatiquement, sans rien enregistrer.
  const PLAN_MARKS = ['feu', 'eau'];
  const MAX_PLAN_MARKS = 20;
  const PLAN_LIMIT = 1000;
  const PLAN_DEFAULT = 2;
  const rectPoints = (w, h) => [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];
  function normalizePoints(points) {
    const minX = Math.min(...points.map((q) => q[0])),
      minY = Math.min(...points.map((q) => q[1]));
    const out = points.map(([x, y]) => [x - minX, y - minY]);
    return {
      points: out,
      w: Math.max(...out.map((q) => q[0])),
      h: Math.max(...out.map((q) => q[1])),
    };
  }
  // Forme de la pièce vue de dessus, en mètres. null = rien à dessiner (façade).
  // measured = false : pas encore de cotes, la pièce est un carré « à relever ».
  function footprint(r) {
    if (!r || r.shape === 'facade') return null;
    if (r.shape === 'stair')
      return { ...normalizePoints(rectPoints(PLAN_DEFAULT, 3)), measured: false, stair: true };
    let g;
    try {
      g = geometry(r.h > 0 ? r : { ...r, h: 1 });
    } catch {
      g = { error: true };
    }
    if (!g.error && r.shape === 'circle' && g.l > 0) {
      const n = 24,
        rad = g.l / 2;
      return {
        ...normalizePoints(
          Array.from({ length: n }, (_, i) => [
            rad + rad * Math.cos((2 * Math.PI * i) / n),
            rad + rad * Math.sin((2 * Math.PI * i) / n),
          ]),
        ),
        measured: true,
      };
    }
    const pts = drawnOutline(r, g);
    if (pts.length >= 3 && pts.every((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]))) {
      const n = normalizePoints(pts.map((q) => [q[0], q[1]]));
      if (n.w > 0 && n.h > 0 && n.w <= PLAN_LIMIT && n.h <= PLAN_LIMIT)
        return { ...n, measured: true };
    }
    return { ...normalizePoints(rectPoints(PLAN_DEFAULT, PLAN_DEFAULT)), measured: false };
  }
  // Forme retournée (miroir gauche-droite) puis tournée de rot quarts de tour (sens horaire).
  function turnedFootprint(fp, rot = 0, flip = false) {
    let pts = fp.points.map(([x, y]) => [flip ? fp.w - x : x, y]);
    for (let i = 0; i < (rot & 3); i++) pts = pts.map(([x, y]) => [-y, x]);
    return normalizePoints(pts);
  }
  function validPlace(v) {
    return (
      !!v &&
      typeof v === 'object' &&
      [v.x, v.y].every(
        (n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= PLAN_LIMIT,
      ) &&
      Number.isInteger(v.rot) &&
      v.rot >= 0 &&
      v.rot <= 3 &&
      typeof v.flip === 'boolean'
    );
  }
  function parsePlace(v) {
    if (!validPlace(v)) throw Error('Place de la pièce sur le plan invalide.');
    return { x: v.x, y: v.y, rot: v.rot, flip: v.flip };
  }
  function parsePlanMarks(v) {
    if (!Array.isArray(v) || v.length > MAX_PLAN_MARKS)
      throw Error('Départs de sinistre invalides.');
    return v.map((m) => {
      if (
        !m ||
        !PLAN_MARKS.includes(m.kind) ||
        ![m.x, m.y].every(
          (n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= PLAN_LIMIT,
        )
      )
        throw Error('Départ de sinistre invalide.');
      return { x: m.x, y: m.y, kind: m.kind };
    });
  }
  // 0.62.0 (AvG 21/12) : étages alignés grâce à l'escalier. Rang d'un niveau d'après son nom
  // (RDC = 0, « 1er étage » ou « R+1 » = 1, Sous-sol = -1) ; null si le nom ne le dit pas.
  function levelRank(name) {
    const s = String(name || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (/^(rdc|rez[ -]?de[ -]?chaussee)$/.test(s)) return 0;
    let m = /^r ?\+ ?(\d{1,2})$/.exec(s) || /^(\d{1,2}) ?(er|re|e|eme|ieme)?( etage)?$/.exec(s);
    if (m) return +m[1];
    if (/^(sous[ -]?sol|r ?- ?1)$/.test(s)) return -1;
    m = /^r ?- ?(\d)$/.exec(s) || /^sous[ -]?sol ?(\d)$/.exec(s);
    return m ? -m[1] : null;
  }
  // Même niveau : même rang, sinon même nom (« Combles » = « combles »).
  function sameLevel(a, b) {
    const ra = levelRank(a),
      rb = levelRank(b);
    if (ra !== null || rb !== null) return ra === rb;
    const n = (x) =>
      String(x || '')
        .trim()
        .toLowerCase();
    return !!n(a) && n(a) === n(b);
  }
  // Cages d'escalier d'un bâtiment : la pièce (rangée sur l'étage home) et les autres étages
  // qu'elle dessert d'après les noms de ses niveaux (RDC, R+1…). Rien d'enregistré.
  function stairLinks(b) {
    const out = [];
    for (const home of b?.floors || [])
      for (const r of home.rooms || []) {
        if (r.shape !== 'stair' || !Array.isArray(r.stair?.levels)) continue;
        const names = r.stair.levels.map((lv) => lv.name);
        const floors = b.floors.filter(
          (f) => f !== home && names.some((n) => sameLevel(n, f.name)),
        );
        if (floors.length) out.push({ r, home, floors });
      }
    return out;
  }
  // Pièces de l'étage posées sur le plan : place enregistrée, sinon rangement automatique en
  // rangées sous les pièces déjà placées (comme un tableau, rien n'est enregistré).
  function planLayout(f) {
    const items = [];
    for (const r of f?.rooms || []) {
      const fp = footprint(r);
      if (!fp) continue;
      const placed = validPlace(r.plan),
        rot = placed ? r.plan.rot : 0,
        flip = placed ? r.plan.flip : false,
        t = turnedFootprint(fp, rot, flip);
      items.push({
        r,
        fp,
        rot,
        flip,
        ...t,
        placed,
        x: placed ? r.plan.x : 0,
        y: placed ? r.plan.y : 0,
      });
    }
    const fixed = items.filter((x) => x.placed);
    let minX = 0,
      maxX = 0,
      bottom = 0;
    if (fixed.length) {
      minX = Math.min(...fixed.map((x) => x.x));
      maxX = Math.max(...fixed.map((x) => x.x + x.w));
      bottom = Math.max(...fixed.map((x) => x.y + x.h)) + 1;
    }
    const gap = 0.5,
      width = Math.max(9, maxX - minX);
    let cx = minX,
      cy = bottom,
      rowH = 0;
    for (const x of items.filter((i) => !i.placed)) {
      if (cx > minX && cx + x.w > minX + width) {
        cx = minX;
        cy += rowH + gap;
        rowH = 0;
      }
      x.x = cx;
      x.y = cy;
      cx += x.w + gap;
      rowH = Math.max(rowH, x.h);
    }
    return items.map((x) => ({ ...x, points: x.points.map(([a, b]) => [a + x.x, b + x.y]) }));
  }
  function duplicate(item) {
    const c = copy(item);
    function renew(x) {
      if (x && typeof x === 'object') {
        if (x.id) x.id = uid();
        Object.values(x).forEach(renew);
      }
    }
    renew(c);
    // Une pièce copiée n'a pas encore de place sur le plan d'ensemble (sinon superposée).
    if (c.shape) delete c.plan;
    if (c.name) c.name += ' · copie';
    return c;
  }
  function addBand(r, key) {
    if (!key.startsWith('wall')) throw Error('La répartition en hauteur concerne les murs.');
    ensureSurfaces(r);
    const surf = r.surfaces[key];
    if (surf.zones.length >= 30) throw Error('Ce mur contient déjà 30 zones.');
    const used = surf.zones.slice(0, -1).reduce((s, z) => s + z.height, 0);
    const remaining = wallProfile(r, key).max - used;
    if (remaining <= 0.02) throw Error('Hauteur restante insuffisante.');
    const last = surf.zones.at(-1);
    last.height = 0;
    surf.zones.push(zone(last.support, last.finish, last.treat));
  }
  function removeBand(r, key, index) {
    const zones = r.surfaces[key].zones;
    if (zones.length < 2) return;
    zones.splice(index, 1);
    zones.at(-1).height = null;
  }
  function exportRows(p) {
    const result = [];
    for (const b of p.buildings)
      for (const f of b.floors)
        for (const r of f.rooms) {
          const m = measure(r);
          if (m.error || !m.valid)
            throw Error(
              'Corriger les dimensions, ouvertures ou zones de « ' + r.name + ' » avant l’export.',
            );
          for (const s of m.rows)
            for (let i = 0; i < s.zones.length; i++) {
              const z = s.zones[i];
              result.push({
                releve: p.name,
                batiment: b.name,
                etage: f.name,
                piece: r.name,
                type: r.type,
                surface: s.label,
                zone: s.wall ? (s.zones.length === 1 ? 'Entier' : 'Zone ' + (i + 1)) : 'Entier',
                support: z.support,
                revetement: z.finish,
                longueur: s.panel ? s.panel.length : s.length,
                largeurPan: s.panel?.width ?? null,
                hauteurDebut: s.profile?.start ?? null,
                hauteurFin: s.profile?.end ?? null,
                bas: s.wall ? z.bottom : null,
                hauteur: z.height,
                brut: z.gross === null ? 'À confirmer' : z.gross,
                ouvertures: z.deduction,
                net: z.net === null ? 'À confirmer' : z.net,
                traiter: z.treat ? 'Oui' : 'Non',
                chantier: z.treat ? (z.net === null ? 'À confirmer' : z.net) : 0,
              });
            }
        }
    return result;
  }
  function csv(p) {
    const columns = [
      ['releve', 'Relevé'],
      ['batiment', 'Bâtiment'],
      ['etage', 'Étage'],
      ['piece', 'Pièce'],
      ['type', 'Type de pièce'],
      ['surface', 'Surface'],
      ['zone', 'Zone'],
      ['support', 'Support'],
      ['revetement', 'Revêtement'],
      ['longueur', 'Longueur mur ou pan (m)'],
      ['largeurPan', 'Largeur réelle du pan (m)'],
      ['hauteurDebut', 'Hauteur début du mur (m)'],
      ['hauteurFin', 'Hauteur fin du mur (m)'],
      ['bas', 'Bas de zone (m)'],
      ['hauteur', 'Hauteur zone (m)'],
      ['brut', 'Brut (m²)'],
      ['ouvertures', 'Ouvertures déduites (m²)'],
      ['net', 'Net (m²)'],
      ['traiter', 'À traiter'],
      ['chantier', 'À traiter (m²)'],
      ...MISSION_COLUMNS,
    ];
    const cell = (v) => {
      let s = typeof v === 'number' ? v.toFixed(4).replace('.', ',') : String(v ?? '');
      if (typeof v === 'string' && /^[\s]*[=+@-]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    return (
      '\uFEFF' +
      [
        columns.map((x) => cell(x[1])).join(';'),
        ...exportRows(p).map((row) => {
          const full = { ...row, ...missionCells(p) };
          return columns.map(([k]) => cell(full[k])).join(';');
        }),
      ].join('\r\n')
    );
  }
  const optionalSize = (v) => {
    if (v === null || v === undefined) return null;
    if (!isLength(v)) throw Error('Dimension invalide.');
    return v;
  };
  function parseRoof(v) {
    if (!ROOF_TYPES.includes(v.type) || ![0, 1, 2, 3].includes(v.side))
      throw Error('Pente du toit invalide.');
    const out = { type: v.type, side: v.side };
    for (const k of ['low1', 'low2', 'flat', 's1', 's2']) out[k] = optionalSize(v[k]);
    return out;
  }
  function parseRoofWindows(v) {
    if (!Array.isArray(v) || v.length > MAX_ROOF_WINDOWS)
      throw Error('Fenêtres de toit invalides.');
    return v.map((x) => {
      if (!x || !/^ceiling([1-9]|1[0-6])$/.test(x.pan)) throw Error('Fenêtre de toit invalide.');
      const qty = x.qty ?? 1;
      if (!Number.isInteger(qty) || qty < 0 || qty > 100000) throw Error('Quantité invalide.');
      return {
        id: uid(),
        pan: x.pan,
        width: optionalSize(x.width),
        height: optionalSize(x.height),
        qty,
      };
    });
  }
  function parseImport(input) {
    const x = typeof input === 'string' ? JSON.parse(input) : input;
    if (x.schema !== 2 || !Array.isArray(x.buildings) || x.buildings.length > 100)
      throw Error('Format de relevé incompatible.');
    const text = (v) => {
      if (typeof v !== 'string' || v.length > 200) throw Error('Libellé invalide.');
      return v;
    };
    const num = (v) => {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100000)
        throw Error('Dimension invalide.');
      return v;
    };
    let count = 0;
    const p = {
      schema: 2,
      id: uid(),
      name: text(x.name),
      // Relevé d'origine (0.16.0) : identifiant du relevé sur l'appareil qui l'a créé, pour
      // reconnaître une nouvelle version du même relevé lors d'une reprise tablette → PC.
      ...(typeof x.origin === 'string' && /^[a-zA-Z0-9-]{1,100}$/.test(x.origin)
        ? { origin: x.origin }
        : {}),
      ...(x.mission !== undefined ? { mission: parseMission(x.mission) } : {}),
      ...(x.appel !== undefined ? { appel: parseAppel(x.appel) } : {}),
      ...(x.depart !== undefined ? { depart: parseDepart(x.depart) } : {}),
      ...(x.moyens !== undefined ? { moyens: parseMoyens(x.moyens) } : {}),
      ...(x.prix !== undefined ? { prix: cleanPrix(x.prix) } : {}),
      ...(x.synthese !== undefined ? { synthese: parseSynthese(x.synthese) } : {}),
      updatedAt: new Date().toISOString(),
      buildings: x.buildings.map((b) => {
        if (!Array.isArray(b.floors) || b.floors.length > 100) throw Error('Étages invalides.');
        return {
          id: uid(),
          name: text(b.name),
          floors: b.floors.map((f) => {
            if (!Array.isArray(f.rooms) || f.rooms.length > 200) throw Error('Pièces invalides.');
            return {
              id: uid(),
              name: text(f.name),
              ...(f.marks !== undefined ? { marks: parsePlanMarks(f.marks) } : {}),
              rooms: f.rooms.map((v) => {
                if (++count > 1000) throw Error('Relevé trop volumineux.');
                const r = {
                  id: uid(),
                  name: text(v.name),
                  type: text(v.type),
                  shape: v.shape,
                  l: num(v.l),
                  w: num(v.w),
                  h: num(v.h),
                  cx: num(v.cx),
                  cy: num(v.cy),
                  deduct: v.deduct !== false,
                  openings: [],
                  surfaces: {},
                };
                if (v.ceiling !== undefined) {
                  if (
                    !v.ceiling ||
                    typeof v.ceiling.enabled !== 'boolean' ||
                    !Array.isArray(v.ceiling.panels) ||
                    v.ceiling.panels.length > 16
                  )
                    throw Error('Pans de plafond invalides.');
                  const used = new Set();
                  r.ceiling = {
                    enabled: v.ceiling.enabled,
                    panels: v.ceiling.panels.map((p) => {
                      if (
                        !/^ceiling([1-9]|1[0-6])$/.test(p.key) ||
                        used.has(p.key) ||
                        !['horizontal', 'sloped'].includes(p.kind)
                      )
                        throw Error('Pan de plafond invalide.');
                      used.add(p.key);
                      return {
                        key: p.key,
                        name: text(p.name),
                        kind: p.kind,
                        length: num(p.length),
                        width: num(p.width),
                      };
                    }),
                    ...(v.ceiling.roof ? { roof: parseRoof(v.ceiling.roof) } : {}),
                    ...(v.ceiling.windows !== undefined
                      ? { windows: parseRoofWindows(v.ceiling.windows) }
                      : {}),
                  };
                }
                if (v.wallHeights !== undefined) {
                  if (
                    !v.wallHeights ||
                    typeof v.wallHeights !== 'object' ||
                    Array.isArray(v.wallHeights)
                  )
                    throw Error('Hauteurs invalides.');
                  r.wallHeights = {};
                  for (const [key, h] of Object.entries(v.wallHeights)) {
                    if (!/^wall[A-P]$/.test(key) || !Array.isArray(h) || h.length !== 2)
                      throw Error('Hauteurs du mur invalides.');
                    r.wallHeights[key] = h.map(num);
                  }
                }
                if (v.quadByWalls !== undefined) {
                  if (typeof v.quadByWalls !== 'boolean') throw Error('Mode de saisie invalide.');
                  r.quadByWalls = v.quadByWalls;
                }
                if (v.quadWalls !== undefined) {
                  if (!Array.isArray(v.quadWalls) || v.quadWalls.length !== 4)
                    throw Error('Quatre murs requis.');
                  r.quadWalls = v.quadWalls.map(num);
                }
                if (r.quadByWalls && !r.quadWalls) r.quadWalls = [0, 0, 0, 0];
                if (v.measureConfirmation !== undefined) {
                  if (
                    typeof v.measureConfirmation !== 'string' ||
                    v.measureConfirmation.length > 20000
                  )
                    throw Error('Confirmation invalide.');
                  r.measureConfirmation = v.measureConfirmation;
                }
                if (v.lWalls !== undefined) {
                  if (!Array.isArray(v.lWalls) || v.lWalls.length !== 6)
                    throw Error('Six murs requis pour le L.');
                  r.lWalls = v.lWalls.map(num);
                }
                if (v.lOrientation !== undefined) {
                  if (!Number.isInteger(v.lOrientation) || v.lOrientation < 0 || v.lOrientation > 3)
                    throw Error('Orientation du L invalide.');
                  r.lOrientation = v.lOrientation;
                }
                if (v.free !== undefined) {
                  if (
                    !v.free ||
                    !Array.isArray(v.free.points) ||
                    v.free.points.length > 16 ||
                    typeof v.free.closed !== 'boolean'
                  )
                    throw Error('Contour libre invalide.');
                  r.free = {
                    closed: v.free.closed,
                    points: v.free.points.map((p) => ({
                      x: num(p.x),
                      y: num(p.y),
                      length: num(p.length),
                    })),
                    diagonals: {},
                  };
                  for (const [key, value] of Object.entries(v.free.diagonals || {})) {
                    if (!/^\d{1,2}-\d{1,2}$/.test(key)) throw Error('Diagonale invalide.');
                    const [a, b] = key.split('-').map(Number);
                    if (a >= b || b >= r.free.points.length) throw Error('Diagonale invalide.');
                    r.free.diagonals[key] = num(value);
                  }
                }
                if (!['rect', 'square', 'circle', 'l', 'free', 'facade', 'stair'].includes(r.shape))
                  throw Error('Forme inconnue.');
                if (r.shape === 'stair') r.stair = parseStair(v.stair);
                if (!Array.isArray(v.openings) || v.openings.length > 200)
                  throw Error('Ouvertures invalides.');
                r.openings = v.openings.map((o) => {
                  if (!/^wall[A-Z]$/.test(o.wall)) throw Error('Mur invalide.');
                  const out = {
                    id: uid(),
                    wall: o.wall,
                    type: text(o.type),
                    width: num(o.width),
                    height: num(o.height),
                    bottom: num(o.bottom),
                    qty: num(o.qty),
                  };
                  if (o.offset !== undefined) {
                    out.offset = num(o.offset);
                    // 0.65.0 : place trouvée par le plan d'ensemble (porte commune).
                    if (o.auto === true) out.auto = true;
                  }
                  if (!(
                    out.width > 0 &&
                    out.height > 0 &&
                    Number.isInteger(out.qty) &&
                    out.qty > 0
                  ))
                    throw Error('Ouverture invalide.');
                  return out;
                });
                for (const [key, s] of Object.entries(v.surfaces || {})) {
                  if (
                    !/^(floor|ceiling(?:[1-9]|1[0-6])?|wall[A-Z])$/.test(key) &&
                    !(r.shape === 'stair' && STAIR_KEY.test(key))
                  )
                    continue;
                  if (
                    !Array.isArray(s.zones) ||
                    !s.zones.length ||
                    s.zones.length > 30 ||
                    (!key.startsWith('wall') && s.zones.length !== 1)
                  )
                    throw Error('Zones invalides.');
                  r.surfaces[key] = {
                    zones: s.zones.map((z, i) => ({
                      id: uid(),
                      support: text(z.support),
                      finish: text(z.finish),
                      treat: z.treat !== false,
                      height: i === s.zones.length - 1 ? null : num(z.height),
                      ...(SURFACE_ACTIONS.includes(z.action) ? { action: z.action } : {}),
                    })),
                    ...(s.parts !== undefined ? { parts: parseParts(s.parts) } : {}),
                  };
                }
                if (v.notes !== undefined) r.notes = noteText(v.notes);
                if (v.items !== undefined) r.items = parseItems(v.items);
                if (v.elements !== undefined)
                  // 0.54.0 : migration « Nettoyer » → « Décontaminer » (anciens relevés).
                  r.elements = parseItems(
                    Array.isArray(v.elements)
                      ? v.elements.map((x) =>
                          x && x.action === 'Nettoyer' ? { ...x, action: 'Décontaminer' } : x,
                        )
                      : v.elements,
                    ['action', ['', ...ELEMENT_ACTIONS], ''],
                  );
                if (v.meubles !== undefined)
                  r.meubles = parseItems(v.meubles, ['kind', MEUBLE_KINDS, 'Libre']).map((x, i) =>
                    withFronts(x, v.meubles[i]),
                  );
                if (v.photos !== undefined) r.photos = parsePhotos(v.photos);
                if (v.humidite !== undefined) r.humidite = parseHumidite(v.humidite);
                if (v.suspicions !== undefined) r.suspicions = parseSuspicions(v.suspicions);
                if (v.enfumage !== undefined && v.enfumage !== null) {
                  if (!Number.isInteger(v.enfumage) || v.enfumage < 0 || v.enfumage > 4)
                    throw Error('Enfumage invalide.');
                  r.enfumage = v.enfumage;
                }
                if (ASSECHEMENT_PIECE.includes(v.assechement)) r.assechement = v.assechement;
                if (v.plan !== undefined) r.plan = parsePlace(v.plan);
                ensureSurfaces(r);
                return r;
              }),
            };
          }),
        };
      }),
    };
    return applyBpu(p);
  }
  // Carnet de chantier : notes libres et quantités saisies à la main, par pièce.
  const UNITS = ['m²', 'ml', 'u', 'm³'];
  const MAX_NOTE = 4000;
  const MAX_ITEMS = 100;
  function noteText(v) {
    if (typeof v !== 'string' || v.length > MAX_NOTE) throw Error('Note invalide.');
    return v;
  }
  function item(label = '', unit = 'm²') {
    return { id: uid(), label, qty: null, unit, note: '' };
  }
  // Visite (0.6.0) : niveau d'enfumage, éléments (menuiseries, plinthes…) et meubles par pièce.
  const ENFUMAGE = ['Aucun', 'Léger', 'Moyen', 'Fort', 'Très fort'];
  // 0.54.0 (AvG) : « Décontaminer », jamais « Nettoyer » (métier : décontamination après sinistre).
  // Les anciens relevés gardent « Nettoyer » en mémoire : elementAction() le lit comme « Décontaminer ».
  const ELEMENT_ACTIONS = ['Décontaminer', 'Décaper', 'Encapsuler', 'Déposer'];
  const elementAction = (a) => (a === 'Nettoyer' ? 'Décontaminer' : a || '');
  const MEUBLE_KINDS = ['Rattaché', 'Libre'];
  // 0.18.0 (AvG) : nombre de portes et de tiroirs d'un meuble (cuisine haute/basse, commode…),
  // en tout pour la ligne. Facultatif : absent = non compté.
  const MAX_FRONTS = 1000;
  function withFronts(out, x) {
    for (const k of ['portes', 'tiroirs']) {
      const v = x?.[k];
      if (v === undefined || v === null) continue;
      if (!Number.isInteger(v) || v < 0 || v > MAX_FRONTS) throw Error('Nombre invalide.');
      out[k] = v;
    }
    return out;
  }
  function frontsText(x) {
    const p = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
    return [
      Number.isInteger(x?.portes) && x.portes > 0 ? p(x.portes, 'porte') : '',
      Number.isInteger(x?.tiroirs) && x.tiroirs > 0 ? p(x.tiroirs, 'tiroir') : '',
    ]
      .filter(Boolean)
      .join(', ');
  }
  // Action par surface traitée : nettoyer (défaut), déposer, ou les deux (portions à déposer,
  // le reste à nettoyer). Une portion = L × H, ou une surface en m² saisie directement.
  // 0.41.0 (AvG) : « depnet » = déposer le revêtement puis nettoyer le support (deux lignes).
  const SURFACE_ACTIONS = ['deposer', 'mixte', 'depnet'];
  const MAX_PARTS = 20;
  function parseParts(list) {
    if (!Array.isArray(list) || list.length > MAX_PARTS) throw Error('Portions invalides.');
    const n = (v) => {
      if (v === null || v === undefined) return null;
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > MAX_MEASURE)
        throw Error('Portion invalide.');
      return v;
    };
    return list.map((x) => {
      if (!x || typeof x !== 'object') throw Error('Portion invalide.');
      return { id: uid(), l: n(x.l), h: n(x.h) };
    });
  }
  // Surface d'une portion : L × H, ou L seul = m² saisis directement. null si vide.
  function partArea(x) {
    if (!(x?.l > 0)) return null;
    return Math.round((x.h > 0 ? x.l * x.h : x.l) * 100) / 100;
  }
  function partsArea(parts) {
    return Math.round((parts || []).reduce((a, x) => a + (partArea(x) || 0), 0) * 100) / 100;
  }
  // Surface qu'on peut déposer dans ces zones : toujours sans les ouvertures.
  const removableArea = (zones) => sumKnown(zones.map((z) => z.clear));
  function partText(x) {
    const f = (v) => String(v).replace('.', ',');
    return x?.l > 0 ? (x.h > 0 ? f(x.l) + ' × ' + f(x.h) : f(x.l) + ' m²') : '';
  }
  // Plinthes : périmètre mesuré moins la largeur des portes. null si la pièce n'est pas mesurée.
  function plinthes(r) {
    if (r.shape === 'facade' || r.shape === 'stair') return null;
    const m = measure(r);
    if (m.error || !Number.isFinite(m.perimeter)) return null;
    const doors = (r.openings || [])
      .filter((o) => /porte/i.test(o.type))
      .reduce((a, o) => a + o.width * (o.qty || 1), 0);
    // Sous le toit, pas de plinthe là où la pente touche le sol.
    const none = m.rows
      .filter((x) => x.wall && x.profile.max === 0)
      .reduce((a, x) => a + x.length, 0);
    return Math.max(0, Math.round((m.perimeter - none - doors) * 100) / 100);
  }
  // Photos (0.12.0) : la pièce ne garde que des références ; les images sont des fichiers
  // gérés par la plateforme (jamais dans la sauvegarde JSON).
  const PHOTO_FILE = /^ph-[a-z0-9-]{6,60}\.jpg$/,
    PHOTO_TAG =
      /^(|general|meuble|floor|ceiling(?:[1-9]|1[0-6])?|wall[A-Z]|(?:floor[SP]|ceiling[SP]|wall[A-P]|niv)_[a-z0-9]{2,12})$/,
    MAX_PHOTOS = 400;
  function parsePhotos(list) {
    if (!Array.isArray(list) || list.length > MAX_PHOTOS) throw Error('Photos invalides.');
    return list.map((x) => {
      if (!x || typeof x !== 'object' || typeof x.file !== 'string' || !PHOTO_FILE.test(x.file))
        throw Error('Photo invalide.');
      const tag = typeof x.tag === 'string' && PHOTO_TAG.test(x.tag) ? x.tag : '';
      return {
        id: uid(),
        file: x.file,
        tag,
        note: noteText(x.note ?? ''),
        at: typeof x.at === 'string' && x.at.length < 40 ? x.at : '',
        ...(x.marks === undefined ? {} : { marks: parseMarks(x.marks) }),
        // 0.29.0 : version mise dans les PDF (absente = annotée ; orig = originale ; both = les deux).
        ...(PHOTO_SHOW.includes(x.show) ? { show: x.show } : {}),
        // 0.54.0 (AvG) : photo clé (★), reprise en page 1 « Synthèse » du rapport.
        ...(x.key === true ? { key: true } : {}),
      };
    });
  }
  // 0.21.0 : annotations d'une photo (cercle, flèche, texte), couche posée sur l'original, en
  // pixels de l'image d'origine (w × h). L'image elle-même n'est jamais modifiée.
  // 0.29.0 : + cadre (rect) et couleur facultative (absente = rouge).
  const MARK_TYPES = ['circle', 'arrow', 'text', 'rect'],
    MARK_COLORS = ['red', 'yellow', 'blue', 'white', 'black'],
    PHOTO_SHOW = ['orig', 'both'],
    MAX_MARKS = 30;
  function parseMarks(v) {
    const dim = (n) => Number.isInteger(n) && n > 0 && n <= 20000;
    if (!v || typeof v !== 'object' || !dim(v.w) || !dim(v.h) || !Array.isArray(v.items))
      throw Error('Annotations de photo invalides.');
    if (v.items.length > MAX_MARKS) throw Error('Trop d’annotations sur une photo.');
    const lim = 2 * Math.max(v.w, v.h),
      num = (n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= lim;
    return {
      w: v.w,
      h: v.h,
      items: v.items.map((m) => {
        if (!m || !MARK_TYPES.includes(m.t) || ![m.x1, m.y1, m.x2, m.y2].every(num))
          throw Error('Annotation de photo invalide.');
        const out = { t: m.t, x1: m.x1, y1: m.y1, x2: m.x2, y2: m.y2 };
        if (m.c !== undefined) {
          if (!MARK_COLORS.includes(m.c)) throw Error('Couleur d’annotation invalide.');
          out.c = m.c;
        }
        if (m.t === 'text') {
          if (typeof m.text !== 'string' || !m.text.trim() || m.text.length > 80)
            throw Error('Texte d’annotation invalide.');
          out.text = m.text;
        }
        return out;
      }),
    };
  }
  function parseItems(list, extra) {
    if (!Array.isArray(list) || list.length > MAX_ITEMS) throw Error('Quantités invalides.');
    return list.map((x) => {
      if (!x || typeof x !== 'object') throw Error('Quantité invalide.');
      if (typeof x.label !== 'string' || x.label.length > 200) throw Error('Libellé invalide.');
      if (!UNITS.includes(x.unit)) throw Error('Unité inconnue.');
      if (
        x.qty !== null &&
        (typeof x.qty !== 'number' || !Number.isFinite(x.qty) || x.qty < 0 || x.qty > 100000)
      )
        throw Error('Quantité invalide.');
      const out = {
        id: uid(),
        label: x.label,
        qty: x.qty,
        unit: x.unit,
        note: noteText(x.note ?? ''),
      };
      if (extra) {
        const [key, allowed, fallback] = extra;
        const v = x[key] ?? fallback;
        if (!allowed.includes(v)) throw Error('Valeur invalide.');
        out[key] = v;
      }
      return out;
    });
  }
  // Volume intérieur : sol × hauteur, seulement quand le plafond est horizontal et uniforme.
  // Sinon null (à confirmer) : jamais de volume inventé.
  function volume(r) {
    if (r.shape === 'facade' || r.shape === 'stair') return null;
    if (r.ceiling?.enabled) {
      // Sous le toit : surface du pignon × profondeur, exact. Pans libres : à confirmer.
      const s = roofShape(r);
      return s?.points
        ? wallBandArea(s.span, { points: s.points, max: r.h }, 0, r.h) * s.depth
        : null;
    }
    const m = measure(r);
    if (m.error || m.area === null || !Number.isFinite(m.area) || m.estimated) return null;
    const g = geometry(r);
    const uniform = g.lengths.every((_, i) => {
      const p = wallProfile(r, wallKey(i));
      return !p.sloped && Math.abs(p.start - r.h) < 1e-8;
    });
    return uniform ? m.area * r.h : null;
  }
  // Export structuré : une ligne par quantité (mesures calculées, quantités saisies, notes).
  // Parcours mission : réception de la mission puis appel client, avant la visite.
  const ORIGINES = [
    'Responsable',
    'Repartim',
    'IMH',
    'Sinapps',
    'Expert',
    'Expert d’assuré',
    'Bailleur',
    'Autre',
  ];
  const SINISTRES = ['Suies / incendie', 'Dégât des eaux', 'Plomb', 'Amiante'];
  const OCCUPANTS = ['Propriétaire', 'Locataire', 'Syndic'];
  const OUI_NON = ['Oui', 'Non', 'À vérifier'];
  // 0.23.0 (AvG) : dégât des eaux → origine de la fuite, recherche de fuite, cause réparée,
  // humidimètre. Champs texte facultatifs, affichés seulement si le sinistre est DDE.
  const MISSION_TEXT = [
    'ref',
    'origine',
    'bpu',
    'client',
    'telephone',
    'adresse',
    'recueLe',
    'fuiteOrigine',
    'fuiteRecherche',
    'fuiteReparee',
    'humidimetre',
    'construction',
  ];
  const FUITE_ORIGINES = [
    'Colonne',
    'Canalisation',
    'Joint / sanitaire',
    'Voisin du dessus',
    'Toiture',
    'Infiltration',
    'Inconnue',
  ];
  const FUITE_RECHERCHE = ['Faite', 'À faire', 'Je ne sais pas'];
  // Relevés d'humidité d'une pièce (0.23.0) : un point = une surface (mur, sol, plafond) et la
  // valeur en % lue sur l'humidimètre. Pas de seuil, rien d'obligatoire.
  const MAX_HUMIDITE = 100;
  const humiditeSurface = (k) =>
    typeof k === 'string' &&
    (/^(wall[A-Z]|floor|ceiling(?:[1-9]|1[0-6])?|niv_[a-z0-9]{2,12})$/.test(k) ||
      STAIR_KEY.test(k));
  const humiditeLabel = (k, r) =>
    stairPlaceLabel(k, r) ||
    (k === 'floor' ? 'Sol' : /^ceiling/.test(k) ? panelLabel(r, k) : 'Mur ' + String(k).slice(4));
  // 0.77.0 : lieu dans une cage d'escalier (« R+1 · Mur A ») : clé d'une surface de niveau,
  // walls_<n> (tous les murs du niveau) ou niv_<n> (le niveau entier). '' pour les autres clés.
  const STAIR_PART_LABEL = {
    niv: '',
    floorS: 'Marches',
    floorP: 'Palier',
    ceilingS: 'Sous-face des marches',
    ceilingP: 'Plafond du palier',
    walls: 'Murs',
  };
  function stairPlaceLabel(k, r, short = false) {
    const m = /^([a-zA-Z]+)_([a-z0-9]+)$/.exec(k || '');
    if (!m) return '';
    const level = short ? '' : r?.stair?.levels.find((x) => x.lid === m[2])?.name || '',
      part = STAIR_PART_LABEL[m[1]] ?? 'Mur ' + m[1].slice(4);
    return [level, part].filter(Boolean).join(' · ') || 'Tout le niveau';
  }
  function parseHumidite(v) {
    if (!Array.isArray(v) || v.length > MAX_HUMIDITE) throw Error('Relevés d’humidité invalides.');
    return v.map((x) => {
      if (!x || typeof x !== 'object' || !humiditeSurface(x.surface))
        throw Error('Relevé d’humidité invalide.');
      if (
        typeof x.valeur !== 'number' ||
        !Number.isFinite(x.valeur) ||
        x.valeur < 0 ||
        x.valeur > 1000
      )
        throw Error('Valeur d’humidité invalide.');
      return { id: uid(), surface: x.surface, valeur: x.valeur };
    });
  }
  // 0.26.0 (AvG) : suspicion plomb ou amiante, sur n'importe quel dossier (DDE, incendie…).
  // Posée sur une surface ou sur toute la pièce, avec la suite à donner. Les prélèvements sont
  // faits par un labo mandaté : on note la demande, puis le résultat quand il arrive.
  const CONSTRUCTION = ['Avant 1949', '1949 à 1997', 'Après juillet 1997', 'Je ne sais pas'];
  // 0.55.0 (AvG 20/12) : dans les rapports, « Je ne sais pas » ou vide = « Non renseignée ».
  const constructionText = (v) => (!v || v === 'Je ne sais pas' ? 'Non renseignée' : v);
  const POLLUANTS = ['Plomb', 'Amiante'];
  const SUSPICION_SUITES = ['Rapport déjà reçu', 'Diagnostic à demander', 'Labo à envoyer'];
  const SUSPICION_RESULTATS = ['Positif', 'Négatif'];
  const MAX_SUSPICIONS = 50;
  const suspicionOu = (k) =>
    typeof k === 'string' &&
    (/^(piece|walls|wall[A-Z]|floor|ceiling(?:[1-9]|1[0-6])?|(?:walls|niv)_[a-z0-9]{2,12})$/.test(
      k,
    ) ||
      STAIR_KEY.test(k));
  const suspicionOuLabel = (k, r) =>
    stairPlaceLabel(k, r) ||
    (k === 'piece'
      ? 'Toute la pièce'
      : k === 'walls'
        ? 'Murs'
        : k === 'floor'
          ? 'Sol'
          : /^ceiling/.test(k)
            ? panelLabel(r, k)
            : 'Mur ' + String(k).slice(4));
  const pick = (list, v) => (list.includes(v) ? v : '');
  function parseSuspicions(v) {
    if (!Array.isArray(v) || v.length > MAX_SUSPICIONS) throw Error('Suspicions invalides.');
    return v.map((x) => {
      if (!x || typeof x !== 'object' || !POLLUANTS.includes(x.polluant) || !suspicionOu(x.ou))
        throw Error('Suspicion invalide.');
      const valeur =
        typeof x.valeur === 'number' && Number.isFinite(x.valeur) && x.valeur >= 0
          ? Math.min(x.valeur, 1e9)
          : null;
      return {
        id: uid(),
        polluant: x.polluant,
        ou: x.ou,
        materiau: shortText(x.materiau, 120),
        suite: pick(SUSPICION_SUITES, x.suite),
        resultat: pick(SUSPICION_RESULTATS, x.resultat),
        valeur,
      };
    });
  }
  // Texte d'une suspicion pour le Bureau, le rapport et les CSV.
  function suspicionNote(x) {
    return [x.materiau, x.suite, x.resultat].filter(Boolean).join(' · ');
  }
  // Rappel « Avant de quitter le chantier » (0.23.0) : cases cochées, jamais bloquantes.
  const DEPART_ITEMS = ['photos', 'taux', 'materiel', 'suspicions'];
  // 0.54.0 : texte « En bref » de la page 1 du rapport, saisi à la main (sinon automatique).
  function parseSynthese(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('Synthèse invalide.');
    const bref = noteText(v.bref ?? '');
    // plan: false = plan d'ensemble laissé hors du PDF (0.81.0) ; absent = inclus s'il est fait.
    return { ...(bref.trim() ? { bref } : {}), ...(v.plan === false ? { plan: false } : {}) };
  }
  function parseDepart(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('Rappel de départ invalide.');
    const r = {};
    for (const k of DEPART_ITEMS) if (v[k] === true) r[k] = true;
    return r;
  }
  // 0.73.0 (AvG 26/12) : moyens à prévoir pour le devis (estimation interne, facultative).
  // Jamais dans le rapport PDF ni les CSV ; suit le dossier dans les sauvegardes.
  const MATERIELS = [
    'Aspirateur HEPA',
    'Monobrosse',
    'Extracteur d’air',
    'Déshumidificateur',
    'Échafaudage',
    'Nacelle',
    'Groupe électrogène',
  ];
  const MAX_MOYENS = { personnes: 50, jours: 365 };
  const MAX_MATERIEL = 30;
  // Ajoute un matériel : la casse ne crée pas de doublon, le nom de la liste l'emporte.
  function addMateriel(list, value) {
    const name = String(value).replace(/\s+/g, ' ').trim().slice(0, 60),
      same = (x) => x.toLocaleLowerCase('fr') === name.toLocaleLowerCase('fr');
    if (!name || list.some(same) || list.length >= MAX_MATERIEL) return list;
    return [...list, MATERIELS.find(same) || name];
  }
  // Boutons − et + : personnes une par une ; jours par demi-journée jusqu'à 2, puis un par un.
  // Sous le minimum, la valeur redevient vide (null), jamais zéro.
  function stepMoyens(key, value, dir) {
    const v = value || 0,
      half = key === 'jours' && (dir > 0 ? v < 2 : v <= 2),
      next = v + dir * (half ? 0.5 : 1);
    return next > 0 ? Math.min(next, MAX_MOYENS[key]) : null;
  }
  function parseMoyens(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('Moyens à prévoir invalides.');
    const number = (key, unit) => {
      const n = v[key];
      if (n === undefined || n === null) return null;
      if (typeof n !== 'number' || !(n > 0) || n > MAX_MOYENS[key] || !Number.isInteger(n / unit))
        throw Error('Moyens à prévoir invalides.');
      return n;
    };
    const list = v.materiel ?? [];
    if (
      !Array.isArray(list) ||
      list.length > MAX_MATERIEL ||
      list.some((x) => typeof x !== 'string' || x.length > 60)
    )
      throw Error('Moyens à prévoir invalides.');
    return {
      personnes: number('personnes', 1),
      jours: number('jours', 0.5),
      materiel: list.reduce(addMateriel, []),
    };
  }
  const moyensOf = (p) => parseMoyens(p?.moyens ?? {});
  const moyensEmpty = (m) => !m.personnes && !m.jours && !m.materiel.length;

  // ── 0.83.0 (AvG 01/01) : prix minimum d'un chantier ─────────────────────────────────────
  // Marge sur le prix de vente (choix d'AvG) : à 60 %, 40 € sur 100 € facturés paient le
  // chantier, donc prix HT = coût ÷ (1 − marge). 100 % est impossible.
  // couts : « Mes coûts », enregistrés avec l'appli. Deux valeurs fixes (technicien à l'heure,
  // heures par jour) et une liste libre de lignes { id, nom, prix, compte } qu'on ajoute, renomme
  // ou supprime. compte : façon de compter (COMPTES) ; « majoration » = % sur la journée.
  // p.prix : marge, lignes utilisées sur ce chantier avec une copie de leur prix, et `n` (null =
  // suit les jours ou les personnes du chantier). `seul` : ligne propre à ce chantier (achat).
  // Un prix absent vaut null, jamais zéro : le prix du chantier reste alors inconnu.
  const COMPTES = [
    ['unite', 'l’unité'],
    ['jour', 'par jour'],
    ['personne', 'par personne et par jour'],
    ['chantier', 'par chantier'],
    ['majoration', '% en plus sur la journée'],
  ];
  const MAX_MARGE = 95;
  const MAX_LIGNES = 60;
  // Lignes de départ, sans prix. Identifiants fixes : les mêmes sur la tablette et sur le PC.
  const LIGNES_DEPART = [
    ['week-end', 'Jour de week-end', 'majoration'],
    ['ferie', 'Jour férié', 'majoration'],
    ['benne-8', 'Benne 8 m³', 'unite'],
    ['benne-15', 'Benne 15 m³', 'unite'],
    ['benne-20', 'Benne 20 m³', 'unite'],
    ['benne-30', 'Benne 30 m³', 'unite'],
    ['camion', 'Camion déchets', 'unite'],
    ['nacelle', 'Nacelle à louer', 'jour'],
    ['groupe', 'Groupe électrogène à louer', 'jour'],
    ['echafaudage', 'Échafaudage', 'chantier'],
  ].map(([id, nom, compte]) => ({ id, nom, prix: null, compte }));
  const numberIn = (v, max) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : null;
  // Lecture tolérante : une ligne illisible disparaît, elle ne bloque jamais un dossier.
  function cleanLigne(v) {
    const nom = (typeof v?.nom === 'string' ? v.nom : '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!nom || typeof v.id !== 'string' || !/^[a-zA-Z0-9-]{1,100}$/.test(v.id)) return null;
    return {
      id: v.id,
      nom,
      prix: numberIn(v.prix, 1000000),
      compte: COMPTES.some(([k]) => k === v.compte) ? v.compte : 'unite',
    };
  }
  function cleanLignes(list, more = () => ({})) {
    const out = [];
    for (const v of Array.isArray(list) ? list : []) {
      const l = cleanLigne(v);
      if (l && out.length < MAX_LIGNES && !out.some((x) => x.id === l.id))
        out.push({ ...l, ...more(v) });
    }
    return out;
  }
  function cleanCouts(v) {
    const x = v && typeof v === 'object' ? v : {};
    return {
      heure: numberIn(x.heure, 100000),
      journee: x.journee === undefined ? 7 : numberIn(x.journee, 24),
      lignes: cleanLignes(Array.isArray(x.lignes) ? x.lignes : LIGNES_DEPART),
    };
  }
  function cleanPrix(v) {
    const x = v && typeof v === 'object' ? v : {};
    return {
      marge: Math.round(numberIn(x.marge, MAX_MARGE) ?? 0),
      heure: numberIn(x.heure, 100000),
      journee: numberIn(x.journee, 24),
      lignes: cleanLignes(x.lignes, (l) => ({
        n: numberIn(l.n, 9999) || null,
        ...(l.seul === true ? { seul: true } : {}),
      })),
    };
  }
  const prixOf = (p) => cleanPrix(p?.prix);
  const ligneIn = (couts, id) => couts.lignes.find((l) => l.id === id);
  // Copie des coûts dans le dossier : un prix déjà calculé ne bouge pas quand « Mes coûts »
  // change. `suivre` = « Mettre à jour » : les coûts du moment remplacent la copie.
  function prixFige(prix, couts, suivre = false) {
    const x = cleanPrix(prix),
      keep = (own, now) => (suivre ? (now ?? own) : (own ?? now));
    return {
      ...x,
      heure: keep(x.heure, couts.heure),
      journee: keep(x.journee, couts.journee),
      lignes: x.lignes.map((l) => {
        const now = l.seul ? null : ligneIn(couts, l.id);
        if (!now) return l;
        return suivre ? { ...l, ...now } : { ...l, prix: l.prix ?? now.prix };
      }),
    };
  }
  // Prix de vente en centimes, arrondi à l'euro du dessus : jamais sous la marge demandée.
  const sellCents = (cost, marge) => Math.ceil(cost / (100 - marge)) * 100;
  // Nombre compté d'une ligne : choisi, ou déduit des jours et des personnes du chantier.
  function nombreLigne(l, m) {
    if (l.compte === 'jour') return l.n ?? m.jours;
    if (l.compte === 'personne') return l.n ?? (m.personnes * m.jours || null);
    if (l.compte === 'majoration') return Math.min(l.n ?? 1, m.jours ?? Infinity);
    return l.n ?? 1;
  }
  function prixMinimum(p, couts, suivre = false) {
    const x = prixFige(p?.prix, couts, suivre),
      m = moyensOf(p),
      cents = (n) => Math.round(n * 100),
      manque = [],
      need = (ok, text, ou) => ok || manque.push({ text, ou });
    need(m.personnes, 'personnes', 'moyens');
    need(m.jours, 'jours', 'moyens');
    need(x.heure !== null, 'coût d’un technicien', 'couts');
    need(x.journee, 'heures par jour', 'couts');
    const known = !manque.length,
      day = known ? m.personnes * x.journee * x.heure : null,
      lignes = x.lignes.map((l) => {
        const n = nombreLigne(l, m);
        need(l.prix !== null, 'prix de « ' + l.nom + ' »', l.seul ? 'chantier' : 'couts');
        let total = null;
        if (l.prix !== null && n !== null)
          if (l.compte !== 'majoration') total = cents(n * l.prix);
          else if (known) total = cents((day * n * l.prix) / 100);
        return { ...l, n, total };
      }),
      res = {
        marge: x.marge,
        personnes: m.personnes,
        jours: m.jours,
        heure: x.heure,
        journee: x.journee,
        mainOeuvre: known ? cents(day * m.jours) : null,
        lignes,
        manque,
        cout: null,
        vente: null,
      };
    if (!manque.length) {
      res.cout = lignes.reduce((a, l) => a + l.total, res.mainOeuvre);
      res.vente = sellCents(res.cout, x.marge);
    }
    return res;
  }
  // « Comparer les équipes » (AvG) : le même nombre de journées de technicien, réparti autrement.
  // Jours entiers, ou demi-journées si le chantier en compte déjà. Pour un même nombre de jours,
  // seule la plus petite équipe est gardée : les autres coûtent forcément plus cher.
  function equipes(p, couts) {
    const m = moyensOf(p),
      work = m.personnes * m.jours,
      part = Number.isInteger(m.jours) ? 1 : 0.5,
      out = [];
    if (!work || prixMinimum(p, couts).cout === null) return out;
    for (let n = Math.max(1, m.personnes - 2); n <= m.personnes + 4; n++) {
      const mine = n === m.personnes,
        jours = mine ? m.jours : Math.ceil(work / n / part - 1e-9) * part;
      if (n > MAX_MOYENS.personnes || jours > MAX_MOYENS.jours) continue;
      if (!mine && out.some((e) => e.jours === jours)) continue;
      const x = prixMinimum({ ...p, moyens: { ...m, personnes: n, jours } }, couts);
      out.push({
        personnes: n,
        jours,
        choix: mine,
        enPlus: n * jours - work,
        cout: x.cout,
        vente: x.vente,
        auJour: x.lignes.filter((l) => l.compte === 'jour').map((l) => ({ nom: l.nom, n: l.n })),
      });
    }
    const low = Math.min(...out.map((e) => e.cout)),
      best = out.filter((e) => e.cout === low);
    // À égalité, aucune n'est mise en avant.
    return out.map((e) => ({ ...e, moinsCher: best.length === 1 && e === best[0] }));
  }
  // Lignes notées à la visite (matériel coché, camion à prévoir) mais pas encore comptées.
  const plainText = (t) =>
    t
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  function lignesNotees(p, couts) {
    const used = prixOf(p).lignes,
      words = moyensOf(p).materiel.map(plainText);
    if (appelOf(p).camion === 'À prévoir') words.push('camion');
    return couts.lignes.filter(
      (l) => !used.some((u) => u.id === l.id) && words.some((w) => plainText(l.nom).includes(w)),
    );
  }
  // 0.37.0 (AvG, lot D) : logement d'habitation, achevé depuis plus de 2 ans (Oui / Non /
  // À vérifier). Simple indication de TVA, jamais obligatoire, aucun prix ni calcul.
  const APPEL_TEXT = [
    'occupant',
    'embellissements',
    'degats',
    'rdv',
    'habitation',
    'plus2ans', // plus demandé depuis la 0.79.1, gardé pour relire les anciens dossiers
    // 0.47.0 (audit du PDF) : conditions d'intervention, facultatives.
    'eau',
    'electricite',
    'acces',
    'stationnement',
    'benne',
    // 0.72.0 (AvG 23/12) : camion déchets (une autre prestation que la benne) et mesures
    // conservatoires demandées (plusieurs choix, gardés en texte : « Bâchage, Étaiement »).
    'camion',
    'conservatoires',
    // 0.78.0 (AvG 27/12) : manutention, demandée en fin de visite.
    'manutention',
    // 0.81.0 (AvG 28/12) : « Pas nécessaire » ou « À vérifier » ; les pièces à assécher, elles,
    // portent le constat « Assèchement nécessaire » dans leurs notes.
    'assechement',
  ];
  // Conditions d'intervention : [champ, libellé, choix]. Rien d'obligatoire ; ce qui reste
  // vide est rappelé en fin de visite.
  const CONDITIONS = [
    ['eau', 'Eau', ['Disponible', 'Coupée', 'À confirmer']],
    ['electricite', 'Électricité', ['Disponible', 'Coupée', 'À confirmer']],
    ['acces', 'Accès', ['Facile', 'Étage sans ascenseur', 'Difficile']],
    ['stationnement', 'Stationnement', ['Facile', 'Difficile', 'Impossible']],
    ['benne', 'Benne', ['Possible', 'Impossible', 'À confirmer']],
    ['camion', 'Camion déchets', ['À prévoir', 'Pas nécessaire', 'À confirmer']],
  ];
  const CONSERVATOIRES = [
    'Bâchage',
    'Étaiement',
    'Pompage de l’eau',
    'Mise en sécurité',
    'Fermeture provisoire',
    'Aucune',
    'À vérifier', // 0.78.0 : on ne sait pas encore, redemandé en fin de visite et au Bureau
  ];
  // Réponse d'une pièce ; « Oui » est le constat « Assèchement nécessaire » dans ses notes.
  const ASSECHEMENT_PIECE = ['Non', 'À vérifier'];
  const ASSECHEMENT_AUCUN = ['Pas nécessaire', 'À vérifier'];
  const MANUTENTION = ['À prévoir', 'Pas nécessaire', 'À vérifier'];
  const conservatoiresOf = (a) => {
    const saved = String(a?.conservatoires || '').split(', ');
    return CONSERVATOIRES.filter((x) => saved.includes(x));
  };
  const CONSERVATOIRES_SEULS = ['Aucune', 'À vérifier'];
  // Vraies mesures seulement, sans « Aucune » ni « À vérifier ».
  const conservatoiresPrevues = (a) =>
    conservatoiresOf(a).filter((x) => !CONSERVATOIRES_SEULS.includes(x));
  // « Aucune » ou « À vérifier » et une vraie mesure s'excluent ; retoucher un choix l'enlève.
  function toggleConservatoire(a, value) {
    const list = conservatoiresOf(a);
    if (list.includes(value)) return list.filter((x) => x !== value).join(', ');
    if (CONSERVATOIRES_SEULS.includes(value)) return value;
    return CONSERVATOIRES.filter(
      (x) => !CONSERVATOIRES_SEULS.includes(x) && (x === value || list.includes(x)),
    ).join(', ');
  }
  const conditionsMissing = (a) =>
    CONDITIONS.filter(([k]) => !a[k] || a[k] === 'À confirmer').map(([, label]) => label);
  function tvaHint(a) {
    if (a.habitation === 'Non') return 'TVA 20 %';
    return a.habitation === 'Oui' ? 'TVA à confirmer (10 ou 20 %)' : '';
  }
  // Pourquoi c'est à confirmer (BOFiP TVA-LIQ-30-20-90-30, § 220 à 310) : une phrase. 0.79.1 :
  // l'âge du logement (2 ans) n'est plus demandé, il ne compte pas pour l'urgence après sinistre.
  const tvaReason = (a) =>
    a.habitation === 'Oui'
      ? 'Décontamination seule : plutôt 20 %. Avec des travaux, ou en urgence après sinistre : 10 % possible.'
      : '';
  // 0.79.0 : repérage avant travaux à demander, pour les pièces à traiter ({ name, suspicions }).
  // Une pièce est couverte si un rapport ou un résultat y est noté pour « Toute la pièce » :
  // un résultat sur une seule surface, ou dans une autre pièce, ne suffit pas.
  // Amiante : bâtiment d'avant juillet 1997 ou d'âge inconnu. Plomb : avant 1949. '' = rien à dire.
  function pollutionAlert(polluant, construction, rooms) {
    const unknown = constructionText(construction) === 'Non renseignée';
    if (
      polluant === 'Amiante' ? construction === 'Après juillet 1997' : construction !== 'Avant 1949'
    )
      return '';
    const received = (r) =>
        (r.suspicions || []).filter(
          (x) => x.polluant === polluant && (x.resultat || x.suite === 'Rapport déjà reçu'),
        ),
      open = rooms.filter((r) => !received(r).some((x) => x.ou === 'piece'));
    if (!open.length) return '';
    return (
      (unknown
        ? 'Date de construction inconnue'
        : 'Construction ' + construction[0].toLowerCase() + construction.slice(1)) +
      (rooms.some((r) => received(r).length)
        ? ' : vérifier que le rapport reçu couvre aussi ' + open.map((r) => r.name).join(', ') + '.'
        : ' : repérage ' +
          polluant.toLowerCase() +
          ' avant travaux à demander si aucun n’est fourni.')
    );
  }
  const tvaMissing = (a) => a.habitation !== 'Oui' && a.habitation !== 'Non';
  function shortText(v, max = 200) {
    if (v === undefined || v === null) return '';
    if (typeof v !== 'string' || v.length > max) throw Error('Champ de mission invalide.');
    return v;
  }
  function missionOf(p) {
    const v = p?.mission && typeof p.mission === 'object' ? p.mission : {};
    const r = {};
    for (const k of MISSION_TEXT) r[k] = typeof v[k] === 'string' ? v[k] : '';
    r.sinistres = Array.isArray(v.sinistres)
      ? v.sinistres.filter((x) => SINISTRES.includes(x))
      : [];
    return r;
  }
  function appelOf(p) {
    const v = p?.appel && typeof p.appel === 'object' ? p.appel : {};
    const r = {};
    for (const k of APPEL_TEXT) r[k] = typeof v[k] === 'string' ? v[k] : '';
    r.notes = typeof v.notes === 'string' ? v.notes : '';
    return r;
  }
  function parseMission(v) {
    if (v === undefined) return undefined;
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('Mission invalide.');
    const r = {};
    for (const k of MISSION_TEXT) r[k] = shortText(v[k]);
    if (v.sinistres !== undefined && !Array.isArray(v.sinistres)) throw Error('Sinistre invalide.');
    r.sinistres = [...new Set((v.sinistres || []).filter((x) => SINISTRES.includes(x)))];
    return r;
  }
  function parseAppel(v) {
    if (v === undefined) return undefined;
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('Appel client invalide.');
    const r = {};
    for (const k of APPEL_TEXT) r[k] = shortText(v[k]);
    r.notes = noteText(v.notes ?? '');
    return r;
  }
  // Colonnes ajoutées en fin de tableau : les colonnes existantes ne bougent pas.
  const MISSION_COLUMNS = [
    ['dossier', 'N° de mission'],
    ['origine', 'Origine'],
    ['bpu', 'BPU'],
    ['sinistre', 'Sinistre'],
    ['client', 'Client'],
    ['adresseChantier', 'Adresse du sinistre'],
    ['occupant', 'Occupant'],
  ];
  function missionCells(p) {
    const m = missionOf(p),
      a = appelOf(p);
    return {
      dossier: m.ref,
      origine: m.origine,
      bpu: m.bpu,
      sinistre: m.sinistres.join(', '),
      client: m.client,
      adresseChantier: m.adresse,
      occupant: a.occupant,
    };
  }
  // Colonnes stables, pensées pour un tableur aujourd'hui et un import Odoo plus tard.
  const LINE_COLUMNS = [
    ['releve', 'Relevé'],
    ['batiment', 'Bâtiment'],
    ['etage', 'Étage'],
    ['piece', 'Pièce'],
    ['typePiece', 'Type de pièce'],
    ['categorie', 'Catégorie'],
    ['libelle', 'Libellé'],
    ['quantite', 'Quantité'],
    ['unite', 'Unité'],
    ['note', 'Note'],
    ...MISSION_COLUMNS,
  ];
  function exportLines(p) {
    const lines = [],
      // 0.47.0 (AvG) : en dégât des eaux, sous une dépose on décontamine (catégorie inchangée
      // « À nettoyer » pour l'export ; seule la note le dit).
      afterDepose = missionOf(p).sinistres.includes('Dégât des eaux')
        ? 'décontamination après dépose'
        : 'après dépose';
    for (const b of p.buildings)
      for (const f of b.floors)
        for (const r of f.rooms) {
          const base = {
            releve: p.name,
            batiment: b.name,
            etage: f.name,
            piece: r.name,
            typePiece: r.type,
          };
          // `cible` (hors colonnes CSV) dit à l'écran où aller compléter la ligne.
          const add = (categorie, libelle, quantite, unite, note = '', cible) =>
            lines.push({ ...base, categorie, libelle, quantite, unite, note, cible });
          const m = measure(r);
          const unknown = m.error ? 'À confirmer : ' + m.error : 'À confirmer';
          const known = (v) => (m.error || v === null || v === undefined ? null : v);
          const st = r.shape === 'stair' ? m.stair : null;
          if (st) {
            // Cage d'escalier : repères de la cage entière ; le détail par niveau suit dans les
            // lignes de surfaces (« R+1 · Marches », « R+1 · Mur A »…).
            const lv = (k, unit, keep = () => true) =>
              st.levels
                .filter((x) => x[k] !== null && keep(x))
                .map(
                  (x) =>
                    x.name + ' ' + String(Math.round(x[k] * 100) / 100).replace('.', ',') + unit,
                )
                .join(' · ');
            add('Mesure', 'Marches (nombre)', st.steps || null, 'u', lv('steps', ''));
            add('Mesure', 'Marches', st.stepArea || null, 'm²', '');
            add('Mesure', 'Paliers', st.landingArea || null, 'm²', '');
            add('Mesure', 'Sous-face des marches', st.underArea || null, 'm²', '');
            add('Mesure', 'Plafond des paliers', st.landingCeilArea || null, 'm²', '');
            add('Mesure', 'Murs nets', st.wallArea || null, 'm²', '');
            // Garde-corps et main courante : une ligne par action ; rien si rien n'est relevé.
            for (const [k, label] of [
              ['guard', 'Garde-corps'],
              ['rail', 'Main courante'],
            ])
              for (const action of [...RAIL_ACTIONS, '']) {
                const keep = (x) => (x[k + 'Action'] || '') === action,
                  list = st.levels.filter((x) => x[k] !== null && keep(x));
                if (!list.length) continue;
                add(
                  action ? 'Élément' : 'Quantité',
                  label + (action ? ' — ' + action : ''),
                  Math.round(list.reduce((a, x) => a + x[k], 0) * 100) / 100,
                  'ml',
                  lv(k, ' ml', keep),
                  { rail: k, label, action, niveaux: list.map((x) => x.name) },
                );
              }
            for (const x of r.stair.levels)
              if (Number.isInteger(x.smoke))
                add('Constat', 'Niveau d’enfumage · ' + x.name, null, '', ENFUMAGE[x.smoke], {
                  niveau: x.lid,
                });
          }
          if (r.shape !== 'facade' && !st) {
            add('Mesure', 'Sol', known(m.area), 'm²', known(m.area) === null ? unknown : '');
            add(
              'Mesure',
              'Plafond',
              known(m.ceilingArea),
              'm²',
              known(m.ceilingArea) === null ? unknown : '',
            );
          }
          if (!st)
            add('Mesure', 'Murs nets', m.error ? null : m.wallNet, 'm²', m.error ? unknown : '');
          if (r.shape !== 'facade' && !st) {
            const v = volume(r);
            add('Mesure', 'Volume', v, 'm³', v === null ? 'À confirmer' : '');
          }
          if (Number.isInteger(r.enfumage))
            add('Constat', 'Niveau d’enfumage', null, '', ENFUMAGE[r.enfumage]);
          const blank = (v) => !String(v || '').trim(),
            manque = (zs) =>
              zs.some((z) => blank(z.finish))
                ? 'revetement'
                : zs.some((z) => blank(z.support))
                  ? 'support'
                  : undefined;
          if (!m.error)
            for (const srow of m.rows) {
              const treated = srow.zones.filter((z) => z.treat);
              if (treated.length && treated.every((z) => z.action === 'mixte')) {
                const support = [
                  ...new Set(
                    treated.map((z) =>
                      [z.support, z.finish].filter((v) => v && v.trim()).join(' · '),
                    ),
                  ),
                ]
                  .filter(Boolean)
                  .join(' / ');
                const parts = r.surfaces[srow.key]?.parts || [];
                const dep = partsArea(parts);
                const ok = treated.every((z) => z.valid) && dep <= removableArea(treated) + 0.005;
                const detail = parts.map(partText).filter(Boolean).join(' + ');
                add(
                  'À déposer',
                  srow.label,
                  ok ? dep : null,
                  'm²',
                  ok
                    ? [support, detail && 'portions ' + detail].filter(Boolean).join(' · ')
                    : 'Portions plus grandes que la surface',
                  {
                    surface: srow.key,
                    index: srow.zones.indexOf(treated[0]),
                    manque: manque(treated),
                    ...(srow.family ? { famille: srow.family, niveau: srow.niveau } : {}),
                  },
                );
                add(
                  'À nettoyer',
                  srow.label,
                  ok ? Math.round((srow.treated - dep) * 100) / 100 : null,
                  'm²',
                  ok ? [support, 'reste'].filter(Boolean).join(' · ') : 'À confirmer',
                  {
                    surface: srow.key,
                    index: srow.zones.indexOf(treated[0]),
                    manque: manque(treated),
                    ...(srow.family ? { famille: srow.family, niveau: srow.niveau } : {}),
                  },
                );
                continue;
              }
              srow.zones.forEach((z, i) => {
                if (!z.treat) return;
                const label = srow.label + (srow.zones.length > 1 ? ' · zone ' + (i + 1) : '');
                if (z.action === 'depnet') {
                  const meta = {
                    surface: srow.key,
                    index: i,
                    manque: manque([z]),
                    ...(srow.family ? { famille: srow.family, niveau: srow.niveau } : {}),
                  };
                  add(
                    'À déposer',
                    label,
                    z.valid ? z.clear : null,
                    'm²',
                    [z.support, z.finish].filter((v) => v && v.trim()).join(' · '),
                    meta,
                  );
                  add(
                    'À nettoyer',
                    label,
                    z.valid ? z.net : null,
                    'm²',
                    [z.support, afterDepose].filter((v) => v && v.trim()).join(' · '),
                    { ...meta },
                  );
                  return;
                }
                add(
                  z.action === 'deposer' ? 'À déposer' : 'À nettoyer',
                  label,
                  z.valid ? z.net : null,
                  'm²',
                  [z.support, z.finish].filter((v) => v && v.trim()).join(' · '),
                  {
                    surface: srow.key,
                    index: i,
                    manque: manque([z]),
                    ...(srow.family ? { famille: srow.family, niveau: srow.niveau } : {}),
                  },
                );
              });
            }
          for (const x of r.elements || [])
            add(
              'Élément',
              x.label + (x.action ? ' — ' + elementAction(x.action) : ''),
              x.qty,
              x.unit,
              x.qty === null ? 'À compléter' : x.note,
              { list: 'elements', id: x.id },
            );
          for (const x of r.meubles || [])
            add(
              x.kind === 'Rattaché' ? 'Meuble rattaché' : 'Meuble libre',
              x.label,
              x.qty,
              x.unit,
              // Portes et tiroirs vont dans la note : colonnes de l'export inchangées.
              x.qty === null
                ? 'À compléter'
                : [frontsText(x), x.note].filter((v) => v && v.trim()).join(' · '),
              { list: 'meubles', id: x.id },
            );
          for (const x of r.items || [])
            add('Quantité', x.label, x.qty, x.unit, x.qty === null ? 'À compléter' : x.note, {
              list: 'items',
              id: x.id,
            });
          (r.humidite || []).forEach((x, i) =>
            add('Humidité', humiditeLabel(x.surface, r), x.valeur, '%', 'Relevé n° ' + (i + 1), {
              list: 'humidite',
              id: x.id,
            }),
          );
          for (const x of r.suspicions || [])
            add(
              'Suspicion',
              x.polluant + ' · ' + suspicionOuLabel(x.ou, r),
              x.valeur,
              x.valeur === null ? '' : x.polluant === 'Plomb' ? 'µg/m²' : '',
              suspicionNote(x),
              { list: 'suspicions', id: x.id },
            );
          if (r.notes && r.notes.trim()) add('Note', 'Note de la pièce', null, '', r.notes.trim());
          if (st)
            for (const x of r.stair.levels)
              if (x.note && x.note.trim()) add('Note', 'Note · ' + x.name, null, '', x.note.trim());
        }
    return lines;
  }
  // Lignes « devis » (0.10.1, demande AvG) : dans une pièce, une ligne par surface (sol, murs,
  // plafond), par action et par support ; jamais d'addition entre pièces ni entre sol, murs et
  // plafond. Les murs d'un même support sont regroupés (« Murs A, B, C »). Le reste du carnet
  // (constat, éléments, mobilier, quantités, notes) est repris tel quel.
  const DEVIS_FORMAT = 'metre-devis-1';
  function devisFamily(libelle) {
    if (/^Sol/.test(libelle)) return 'sol';
    if (/^(Plafond|Rampant)/.test(libelle)) return 'plafond';
    if (/^Mur /.test(libelle)) return 'murs';
    return 'autre';
  }
  // Cage d'escalier (0.38.0) : marches, paliers, sous-face et plafond des paliers sont des
  // familles à part (jamais additionnées entre elles) ; les murs restent groupés par niveau.
  const DEVIS_FAMILY_ORDER = {
      sol: 0,
      marches: 0,
      paliers: 0.5,
      murs: 1,
      plafond: 2,
      sousface: 2,
      plafondPaliers: 2.5,
      autre: 3,
    },
    DEVIS_FAMILY_LABEL = {
      sol: 'Sol',
      murs: 'Murs',
      plafond: 'Plafond',
      autre: 'Autre surface',
      marches: 'Marches',
      paliers: 'Paliers',
      sousface: 'Sous-face des marches',
      plafondPaliers: 'Plafond des paliers',
    };
  // Lignes devis d'UNE pièce (servent aussi à l'écran Bureau).
  function devisRoomLines(p, b, f, r) {
    const lines = exportLines({ ...p, buildings: [{ ...b, floors: [{ ...f, rooms: [r] }] }] }),
      base = {
        releve: p.name,
        batiment: b.name,
        etage: f.name,
        piece: r.name,
        typePiece: r.type,
      },
      groups = new Map();
    for (const l of lines) {
      if (l.categorie !== 'À nettoyer' && l.categorie !== 'À déposer') continue;
      const family = l.cible?.famille || devisFamily(l.libelle),
        stair = !!l.cible?.famille,
        niveau = stair && family === 'murs' ? l.cible.niveau : '',
        parts = (l.note || '').split(' · '),
        support = parts.filter((x) => x && x !== 'reste' && !/^portions /.test(x)).join(' · '),
        k = [family, niveau, l.categorie, support].join('\u0000');
      if (!groups.has(k))
        groups.set(k, {
          base: l,
          family,
          stair,
          niveau,
          categorie: l.categorie,
          support,
          quantite: 0,
          names: [],
          keys: [],
        });
      const g = groups.get(k);
      g.quantite = g.quantite === null || l.quantite === null ? null : g.quantite + l.quantite;
      g.names.push(
        stair
          ? family === 'murs'
            ? l.libelle.replace(/^.* · Mur /, '')
            : l.cible.niveau
          : family === 'murs'
            ? l.libelle.replace(/^Mur /, '')
            : l.libelle,
      );
      if (l.cible?.surface && !g.keys.includes(l.cible.surface)) g.keys.push(l.cible.surface);
    }
    const surfaceLines = [...groups.values()]
      .sort(
        (a, c) =>
          DEVIS_FAMILY_ORDER[a.family] - DEVIS_FAMILY_ORDER[c.family] ||
          (a.categorie === c.categorie ? 0 : a.categorie === 'À nettoyer' ? -1 : 1),
      )
      .map((g) => ({
        ...g.base,
        categorie: g.categorie,
        libelle: g.stair
          ? g.family === 'murs'
            ? (g.names.length > 1 ? 'Murs ' : 'Mur ') + g.niveau + ' · ' + g.names.join(', ')
            : DEVIS_FAMILY_LABEL[g.family] + ' · ' + [...new Set(g.names)].join(', ')
          : g.family === 'murs'
            ? (g.names.length > 1 ? 'Murs ' : 'Mur ') + g.names.join(', ')
            : g.family === 'plafond' &&
                g.names.some((n) => /^(Rampant|Plafond (plat|horizontal))/.test(n))
              ? joinCeilingNames(g.names)
              : g.family === 'autre' || g.names.length > 1
                ? g.names.join(' + ')
                : DEVIS_FAMILY_LABEL[g.family],
        quantite: g.quantite === null ? null : Math.round(g.quantite * 100) / 100,
        unite: 'm²',
        note: g.quantite === null ? 'À confirmer' : g.support,
        surfaces: g.keys,
      }));
    const keep = (test) => lines.filter((l) => test(l.categorie)),
      pl = plinthes(r),
      menuiseries = new Map();
    for (const o of r.openings || []) {
      const t = (o.type || 'Ouverture').trim();
      menuiseries.set(t, (menuiseries.get(t) || 0) + (o.qty > 0 ? o.qty : 1));
    }
    const roofs = roofWindows(r)
      .filter(windowReady)
      .reduce((a, x) => a + x.qty, 0);
    if (roofs) menuiseries.set('Fenêtre de toit', roofs);
    // Cage d'escalier : ouvertures par niveau, une ligne par niveau et par type.
    if (r.shape === 'stair')
      for (const lv of r.stair.levels)
        for (const o of stairLevelSums(r.stair, lv).listed) {
          const t = o.type + ' · ' + lv.name;
          menuiseries.set(t, (menuiseries.get(t) || 0) + o.n);
        }
    return [
      ...keep((c) => c === 'Mesure'),
      ...(pl === null
        ? []
        : [
            {
              ...base,
              categorie: 'Mesure',
              libelle: 'Plinthes',
              quantite: pl,
              unite: 'ml',
              note: '',
            },
          ]),
      ...keep((c) => c === 'Constat'),
      ...keep((c) => c === 'Humidité'),
      ...keep((c) => c === 'Suspicion'),
      ...surfaceLines,
      ...[...menuiseries].map(([t, n]) => ({
        ...base,
        categorie: 'Menuiserie',
        libelle: t,
        quantite: n,
        unite: 'u',
        note: '',
      })),
      ...keep((c) => c === 'Élément'),
      ...keep((c) => c === 'Meuble rattaché' || c === 'Meuble libre'),
      ...keep((c) => c === 'Quantité' || c === 'Note'),
    ];
  }
  function devisLines(p) {
    const out = [];
    for (const b of p.buildings)
      for (const f of b.floors) for (const r of f.rooms) out.push(...devisRoomLines(p, b, f, r));
    return out;
  }
  const DEVIS_COLUMNS = [...LINE_COLUMNS, ['format', 'Format']];
  function csvDevis(p) {
    return (
      '\ufeff' +
      [
        DEVIS_COLUMNS.map((x) => csvCell(x[1])).join(';'),
        ...devisLines(p).map((row) => {
          const full = { ...row, ...missionCells(p), format: DEVIS_FORMAT };
          return DEVIS_COLUMNS.map(([k]) => csvCell(full[k])).join(';');
        }),
      ].join('\r\n')
    );
  }
  function csvCell(v) {
    // Même arrondi que l'écran et le PDF (5,25 × 2,98 = 15,65, pas 15,64).
    let s =
      typeof v === 'number'
        ? v.toLocaleString('fr-FR', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
            useGrouping: false,
          })
        : String(v ?? '');
    if (typeof v === 'string' && /^[\s]*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function csvLines(p) {
    return (
      '﻿' +
      [
        LINE_COLUMNS.map((x) => csvCell(x[1])).join(';'),
        ...exportLines(p).map((row) => {
          const full = { ...row, ...missionCells(p) };
          return LINE_COLUMNS.map(([k]) => csvCell(full[k])).join(';');
        }),
      ].join('\r\n')
    );
  }
  const MAX_MEASURE = 100000;
  function draftNumber(value) {
    const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
    return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= MAX_MEASURE ? n : 0;
  }
  // Un fichier abîmé donne une phrase claire, jamais le message technique du navigateur.
  function parseDraft(input) {
    try {
      return readDraft(input);
    } catch (e) {
      if (!(e instanceof TypeError)) throw e;
      throw Error('le fichier est abîmé, une partie du relevé est illisible.');
    }
  }
  function readDraft(input) {
    const raw = typeof input === 'string' ? JSON.parse(input) : copy(input);
    let repaired = 0;
    const fix = (obj, key) => {
      if (!obj || typeof obj !== 'object') return;
      const value = obj[key];
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        value < 0 ||
        value > MAX_MEASURE
      ) {
        obj[key] = 0;
        repaired++;
      }
    };
    if (raw && Array.isArray(raw.buildings)) {
      for (const b of raw.buildings) {
        if (!Array.isArray(b?.floors)) continue;
        for (const f of b.floors) {
          if (!Array.isArray(f?.rooms)) continue;
          for (const r of f.rooms) {
            for (const k of ['l', 'w', 'h', 'cx', 'cy']) fix(r, k);
            for (const list of [r.items, r.elements, r.meubles])
              if (Array.isArray(list))
                list.forEach((x) => {
                  if (x && x.qty !== null && x.qty !== undefined) {
                    const before = x.qty;
                    fix(x, 'qty');
                    if (x.qty === 0 && before !== 0) x.qty = null;
                  } else if (x) x.qty = null;
                });
            for (const surf of Object.values(r.surfaces || {}))
              if (Array.isArray(surf?.parts))
                surf.parts.forEach((x) => {
                  for (const k of ['l', 'h'])
                    if (x && x[k] !== null && x[k] !== undefined) fix(x, k);
                });
            if (Array.isArray(r.ceiling?.panels))
              r.ceiling.panels.forEach((p) => {
                fix(p, 'length');
                fix(p, 'width');
              });
            // Pièce sous le toit : une mesure illisible redevient « à saisir ».
            for (const x of [r.ceiling?.roof, ...(r.ceiling?.windows || [])])
              if (x && typeof x === 'object')
                for (const k of ['low1', 'low2', 'flat', 's1', 's2', 'width', 'height'])
                  if (x[k] !== null && x[k] !== undefined && !isLength(x[k])) {
                    x[k] = null;
                    repaired++;
                  }
            if (r.wallHeights && typeof r.wallHeights === 'object')
              Object.values(r.wallHeights).forEach((h) => {
                if (Array.isArray(h)) h.forEach((_, i) => fix(h, i));
              });
            if (Array.isArray(r.lWalls)) r.lWalls.forEach((_, i) => fix(r.lWalls, i));
            if (Array.isArray(r.quadWalls)) r.quadWalls.forEach((_, i) => fix(r.quadWalls, i));
            if (Array.isArray(r.free?.points)) r.free.points.forEach((p) => fix(p, 'length'));
            if (r.free?.diagonals)
              Object.keys(r.free.diagonals).forEach((k) => fix(r.free.diagonals, k));
            if (r?.surfaces && typeof r.surfaces === 'object')
              for (const surface of Object.values(r.surfaces)) {
                if (!Array.isArray(surface?.zones)) continue;
                surface.zones.slice(0, -1).forEach((z) => fix(z, 'height'));
              }
          }
        }
      }
    }
    return { project: parseImport(raw), repaired };
  }

  function stepIssues(r, step) {
    // Cage d'escalier : aucune mesure obligatoire (règle AvG) ; seul le revêtement est rappelé.
    if (r.shape === 'stair' && step !== 'surfaces') return [];
    const issues = step === 'geometry' ? [...profileIssues(r), ...ceilingIssues(r)] : [];
    const add = (message, field, extra = {}) => issues.push({ step, message, field, ...extra });
    if (step === 'geometry' && r.shape === 'free') {
      const g = geometry(r);
      if (g.error) add(g.error, '#mw-free-canvas');
      return issues;
    }
    if (step === 'geometry' && quadMode(r)) {
      for (let i = 0; i < 4; i++) {
        const v = r.quadWalls?.[i];
        if (!Number.isFinite(v) || v <= 0 || v > MAX_MEASURE)
          add(
            'Mur ' + String.fromCharCode(65 + i) + ' : renseignez une longueur positive.',
            '#mw-quad-' + i,
          );
      }
      if (!Number.isFinite(r.h) || r.h <= 0 || r.h > MAX_MEASURE)
        add('Hauteur des murs : renseignez une mesure positive.', '#mw-h');
      return issues;
    }
    if (step === 'geometry' && r.shape === 'l' && Array.isArray(r.lWalls)) {
      r.lWalls.forEach((v, i) => {
        if (!Number.isFinite(v) || v <= 0 || v > MAX_MEASURE)
          add(
            'Mur ' + String.fromCharCode(65 + i) + ' : renseignez une longueur positive.',
            '#mw-wall-' + i,
          );
      });
      if (!Number.isFinite(r.h) || r.h <= 0 || r.h > MAX_MEASURE)
        add('Hauteur des murs : renseignez une mesure positive.', '#mw-h');
      if (!issues.length && geometry(r).error) add(geometry(r).error, '#mw-wall-0');
      return issues;
    }
    if (step === 'geometry') {
      const fields = [
        ['l', r.shape === 'circle' ? 'Diamètre' : r.shape === 'square' ? 'Côté' : 'Longueur'],
        ['h', roofOf(r) ? 'Hauteur au plus haut' : 'Hauteur des murs'],
      ];
      if (!['circle', 'square', 'facade'].includes(r.shape)) fields.splice(1, 0, ['w', 'Largeur']);
      if (r.shape === 'l')
        fields.push(['cx', 'Largeur du retrait'], ['cy', 'Profondeur du retrait']);
      for (const [key, label] of fields) {
        if (!Number.isFinite(r[key]) || r[key] <= 0 || r[key] > MAX_MEASURE)
          add(
            label + ' : renseignez une mesure positive (maximum 100 000 m).',
            key === 'h' && roofOf(r) ? '#mw-roof-top' : '#mw-' + key,
          );
      }
      if (!issues.length && geometry(r).error)
        add(geometry(r).error, r.shape === 'l' ? '#mw-cx' : '#mw-l');
    }
    if (step === 'openings') {
      const g = geometry(r);
      if (g.error) return issues;
      for (const o of r.openings) {
        const length = g.lengths[o.wall.charCodeAt(4) - 65];
        if (
          !length ||
          ![o.width, o.height, o.bottom, o.qty].every(Number.isFinite) ||
          o.width <= 0 ||
          o.height <= 0 ||
          o.bottom < 0 ||
          !Number.isInteger(o.qty) ||
          o.qty <= 0 ||
          !openingFits(r, o, length)
        )
          add(
            o.type +
              ' sur le mur ' +
              o.wall.slice(4) +
              ' : ' +
              (lowerFirst(openingFitIssue(r, o, length)) ||
                'vérifiez les dimensions, la quantité et la hauteur depuis le sol.'),
            null,
          );
      }
    }
    if (step === 'surfaces') {
      const m = measure(r);
      if (m.error) {
        add(m.error, null);
        return issues;
      }
      for (const s of m.rows)
        for (const [index, z] of s.zones.entries()) {
          const label = s.label + (s.zones.length > 1 ? ' · zone ' + (index + 1) : '');
          if (!z.valid)
            add(
              s.label + ' : ' + (z.problem || 'vérifiez les hauteurs et les ouvertures') + '.',
              null,
              {
                surface: s.key,
                index,
                zoneField: 'height',
              },
            );
          // Règle AvG (0.10.3) : le revêtement compte pour le devis, le support est secondaire
          // (utile surtout sur les murs, ex. BA13) et ne bloque jamais.
          if (z.treat && !String(z.finish || '').trim())
            add(label + ' : renseignez le revêtement (ou choisissez « Non identifié »).', null, {
              surface: s.key,
              index,
              zoneField: 'finish',
            });
        }
      if (!issues.length && !m.valid) add(m.issues.join(' '), null);
    }
    return issues;
  }

  return {
    stairRoom,
    stairLevel,
    stairNextName,
    stairBelowName,
    stairLevelSums,
    stairLevelState,
    stairFlight,
    stairPlaceLabel,
    RAIL_ACTIONS,
    parseStair,
    STAIR_MODELS,
    MAX_STAIR_LEVELS,
    MAX_STAIR_WALLS,
    MAX_STAIR_LANDINGS,
    MAX_STAIR_OPENINGS,
    STAIR_OPENING_TYPES,
    MAX_SKETCH,
    ceilingPanels,
    ROOF_TYPES,
    roofOf,
    roofShape,
    applyRoof,
    roofWindows,
    windowReady,
    windowArea,
    MAX_ROOF_WINDOWS,
    panelLabel,
    ceilingWarning,
    panelArea,
    ceilingKeys,
    ceilingIssues,
    wallProfile,
    wallBandArea,
    openingFits,
    openingFitIssue,
    openingInCm,
    devisLines,
    parseMarks,
    MAX_MARKS,
    MARK_COLORS,
    devisRoomLines,
    parsePhotos,
    PHOTO_FILE,
    csvDevis,
    DEVIS_FORMAT,
    profileIssues,
    freeLayout,
    freeSimple,
    freeArea,
    quadMode,
    measureSignature,
    lWallValues,
    PLAN_MARKS,
    MAX_PLAN_MARKS,
    drawnOutline,
    footprint,
    turnedFootprint,
    planLayout,
    parsePlace,
    parsePlanMarks,
    levelRank,
    sameLevel,
    stairLinks,
    stepIssues,
    draftNumber,
    parseDraft,
    uid,
    copy,
    zone,
    room,
    floor,
    building,
    project,
    wallKey,
    geometry,
    ensureSurfaces,
    measure,
    totals,
    duplicate,
    roomsIn,
    addBand,
    removeBand,
    exportRows,
    csv,
    parseImport,
    openingArea,
    UNITS,
    ENFUMAGE,
    ELEMENT_ACTIONS,
    elementAction,
    MEUBLE_KINDS,
    MAX_FRONTS,
    frontsText,
    plinthes,
    partArea,
    sketchPolygon,
    partsArea,
    partText,
    MAX_PARTS,
    ORIGINES,
    SINISTRES,
    OCCUPANTS,
    OUI_NON,
    FUITE_ORIGINES,
    FUITE_RECHERCHE,
    MAX_HUMIDITE,
    DEPART_ITEMS,
    humiditeLabel,
    CONSTRUCTION,
    constructionText,
    POLLUANTS,
    SUSPICION_SUITES,
    SUSPICION_RESULTATS,
    MAX_SUSPICIONS,
    suspicionOuLabel,
    suspicionNote,
    missionOf,
    appelOf,
    tvaHint,
    tvaReason,
    pollutionAlert,
    tvaMissing,
    MATERIELS,
    addMateriel,
    stepMoyens,
    moyensOf,
    moyensEmpty,
    MAX_MARGE,
    cleanCouts,
    cleanPrix,
    prixOf,
    COMPTES,
    prixFige,
    lignesNotees,
    equipes,
    prixMinimum,
    sellCents,
    CONDITIONS,
    CONSERVATOIRES,
    conservatoiresOf,
    conservatoiresPrevues,
    MANUTENTION,
    ASSECHEMENT_AUCUN,
    ASSECHEMENT_PIECE,
    bpuVpp,
    applyBpu,
    removableArea,
    toggleConservatoire,
    conditionsMissing,
    item,
    volume,
    exportLines,
    csvLines,
  };
})();
