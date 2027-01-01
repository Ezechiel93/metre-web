/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Plan d’ensemble d’un étage : places des pièces, départs de sinistre, étages reliés.
// Calculs sans affichage, réunis dans MetreCore par src/core.js ; voir docs/architecture.md.
const MetrePlanEnsemble = (() => {
  const { drawnOutline, geometry, rectPoints } = MetreGeometrie;
  const { levelRank } = MetreEscalier;

  // 0.49.0 (AvG 19/12) : plan d'ensemble d'un étage. Chaque pièce garde sa place
  // r.plan = { x, y, rot, flip } en mètres (coin haut gauche de sa forme une fois retournée puis
  // tournée de rot × 90°). L'étage garde les départs de sinistre f.marks = [{ x, y, kind }].
  // Rien d'obligatoire : une pièce jamais placée est rangée automatiquement, sans rien enregistrer.
  const PLAN_MARKS = ['feu', 'eau'];
  const MAX_PLAN_MARKS = 20;
  const PLAN_LIMIT = 1000;
  const PLAN_DEFAULT = 2;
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

  return {
    PLAN_MARKS,
    MAX_PLAN_MARKS,
    footprint,
    turnedFootprint,
    parsePlace,
    parsePlanMarks,
    sameLevel,
    stairLinks,
    planLayout,
  };
})();
