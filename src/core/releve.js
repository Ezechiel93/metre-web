/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Lecture et validation d’un dossier (sauvegarde, reprise, brouillon).
// Calculs sans affichage, réunis dans MetreCore par src/core.js ; voir docs/architecture.md.
const MetreReleve = (() => {
  const { optionalSize, uid, noteText, MAX_MEASURE, copy, isLength } = MetreBase;
  const { ASSECHEMENT_PIECE, parseMission, parseAppel } = MetreMission;
  const { STAIR_KEY, parseStair } = MetreEscalier;
  const { ROOF_TYPES, MAX_ROOF_WINDOWS } = MetreOuvertures;
  const { ensureSurfaces, applyBpu } = MetreSurfaces;
  const {
    ELEMENT_ACTIONS,
    MEUBLE_KINDS,
    withFronts,
    SURFACE_ACTIONS,
    parseParts,
    parsePhotos,
    parseItems,
    parseHumidite,
    parseSuspicions,
    parseSynthese,
    parseDepart,
    parseMoyens,
  } = MetreCarnet;
  const { parsePlace, parsePlanMarks } = MetrePlanEnsemble;
  const { cleanPrix } = MetrePrix;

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

  return { parseImport, draftNumber, parseDraft };
})();
