/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Cage d’escalier : niveaux, marches, paliers, murs, surfaces.
// Calculs sans affichage, réunis dans MetreCore par src/core.js ; voir docs/architecture.md.
const MetreEscalier = (() => {
  const { room, zone, noteText } = MetreBase;
  const { wallBandArea } = MetreGeometrie;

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

  return {
    STAIR_MODELS,
    STAIR_KEY,
    MAX_STAIR_LEVELS,
    MAX_STAIR_WALLS,
    MAX_STAIR_LANDINGS,
    MAX_STAIR_OPENINGS,
    STAIR_OPENING_TYPES,
    RAIL_ACTIONS,
    MAX_SKETCH,
    stairLevel,
    stairNextName,
    stairBelowName,
    stairRoom,
    stairLevelSums,
    stairFlight,
    stairLevelState,
    stairWallHeight,
    counted,
    stairMeasure,
    parseStair,
    levelRank,
  };
})();
