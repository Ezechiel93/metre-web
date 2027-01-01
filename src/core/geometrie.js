/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Géométrie : formes, murs mesurés, plan à main levée et son redressement.
// Calculs sans affichage, réunis dans MetreCore par src/core.js ; voir docs/architecture.md.
const MetreGeometrie = (() => {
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
  const rectPoints = (w, h) => [
    [0, 0],
    [w, 0],
    [w, h],
    [0, h],
  ];

  return {
    wallKey,
    lWallValues,
    quadMode,
    measureSignature,
    freeArea,
    freeSimple,
    sketchPolygon,
    freeLayout,
    drawnOutline,
    geometry,
    wallBandArea,
    rectPoints,
  };
})();
