/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Carnet : notes, quantités, mobilier, photos, humidité, suspicions, moyens à prévoir.
// Calculs sans affichage, réunis dans MetreCore par src/core.js ; voir docs/architecture.md.
const MetreCarnet = (() => {
  const { uid, MAX_MEASURE, sumKnown, noteText, shortText } = MetreBase;
  const { wallKey, geometry, wallBandArea } = MetreGeometrie;
  const { STAIR_KEY } = MetreEscalier;
  const { roofShape, wallProfile, panelLabel } = MetreOuvertures;
  const { measure } = MetreSurfaces;

  // Carnet de chantier : notes libres et quantités saisies à la main, par pièce.
  const UNITS = ['m²', 'ml', 'u', 'm³'];
  const MAX_ITEMS = 100;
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

  return {
    UNITS,
    item,
    ENFUMAGE,
    ELEMENT_ACTIONS,
    elementAction,
    MEUBLE_KINDS,
    MAX_FRONTS,
    withFronts,
    frontsText,
    SURFACE_ACTIONS,
    MAX_PARTS,
    parseParts,
    partArea,
    partsArea,
    removableArea,
    partText,
    plinthes,
    PHOTO_FILE,
    parsePhotos,
    MARK_COLORS,
    MAX_MARKS,
    parseMarks,
    parseItems,
    volume,
    MAX_HUMIDITE,
    humiditeLabel,
    stairPlaceLabel,
    parseHumidite,
    POLLUANTS,
    SUSPICION_SUITES,
    SUSPICION_RESULTATS,
    MAX_SUSPICIONS,
    suspicionOuLabel,
    parseSuspicions,
    suspicionNote,
    DEPART_ITEMS,
    parseSynthese,
    parseDepart,
    MATERIELS,
    MAX_MOYENS,
    addMateriel,
    stepMoyens,
    parseMoyens,
    moyensOf,
    moyensEmpty,
  };
})();
