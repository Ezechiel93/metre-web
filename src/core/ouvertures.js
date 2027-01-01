/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Plafonds, pièce sous le toit, hauteurs particulières, portes et fenêtres.
// Calculs sans affichage, réunis dans MetreCore par src/core.js ; voir docs/architecture.md.
const MetreOuvertures = (() => {
  const { isLength } = MetreBase;
  const { quadMode, wallKey, geometry } = MetreGeometrie;
  const { stairWallHeight } = MetreEscalier;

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

  return {
    ROOF_TYPES,
    roofOf,
    roofShape,
    applyRoof,
    MAX_ROOF_WINDOWS,
    roofWindows,
    windowReady,
    windowArea,
    panelLabel,
    joinCeilingNames,
    ceilingPanels,
    panelArea,
    panelNet,
    ceilingKeys,
    ceilingIssues,
    wallProfile,
    openingFits,
    openingInCm,
    openingFitIssue,
    profileIssues,
    openingArea,
  };
})();
