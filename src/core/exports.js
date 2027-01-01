/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Exports CSV : surfaces, lignes détaillées, devis.
// Calculs sans affichage, réunis dans MetreCore par src/core.js ; voir docs/architecture.md.
const MetreExports = (() => {
  const { MISSION_COLUMNS, missionCells, missionOf } = MetreMission;
  const { RAIL_ACTIONS, stairLevelSums } = MetreEscalier;
  const { roofWindows, windowReady, joinCeilingNames } = MetreOuvertures;
  const { measure } = MetreSurfaces;
  const {
    ENFUMAGE,
    elementAction,
    frontsText,
    partsArea,
    removableArea,
    partText,
    volume,
    humiditeLabel,
    suspicionOuLabel,
    suspicionNote,
    plinthes,
  } = MetreCarnet;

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

  return {
    exportRows,
    csv,
    exportLines,
    DEVIS_FORMAT,
    devisRoomLines,
    devisLines,
    csvDevis,
    csvLines,
  };
})();
