/* Métré — © 2026 Ezechiel93 (L.H.). Tous droits réservés. Voir LICENSE. */
// Fiche pièce du rapport PDF (0.75.0, maquette d'AvG du 27/12/2026) : une page par pièce, au
// style de la synthèse. De haut en bas : points d'attention, plan et photo, surfaces en tout
// (sol, murs, plafond, jamais additionnés entre eux), la pièce, détail des murs, le reste.
// Script classique partagé avec les autres fichiers de src/app/ (portée globale commune),
// chargé après report.js et synthese.js ; voir docs/architecture.md.

import { C, esc, fmt } from './base.js';
import { suspValeur } from './diagnostics.js';
import { encastreText, noteHas } from './notes.js';
import { stairSketchSvg } from './stair-schema.js';
import { stairSmokeRange } from './stair-surfaces.js';
import { SP_PRINT_SMOKE } from './site-plan-geometry.js';
import { lowerFirst } from './bureau.js';
import { photoPdfImg, photoTagLabel } from './photos.js';
import { RP_WATCH, reportBox, reportPlan, rpDate, rpM2, rpNotes, rpQty } from './report.js';
import { synthFrame, synthSmoke } from './synthese.js';

const FICHE_FAMS = [
  ['floor', 'Sol'],
  ['wall', 'Murs'],
  ['ceiling', 'Plafond'],
];
const ficheFam = (key) => FICHE_FAMS.find(([f]) => key.startsWith(f))[0];
const ficheM2 = (v) => (v === null ? '<span class="rp-todo">à confirmer</span>' : rpM2(v));
const ficheSupport = (z) =>
  [z.support, z.finish]
    .map((v) => (v || '').trim())
    .filter(Boolean)
    .map((v, i) => (i ? lowerFirst(v) : v))
    .join(', ');

// Ce qui est à faire sur une surface mesurée (mêmes règles que les lignes du Bureau) : une ligne
// par revêtement. dep / dec : m² à déposer / à décontaminer ; null = à confirmer.
function ficheZones(r, row) {
  // Chaque surface est arrondie avant d'être additionnée, comme dans la synthèse : les deux
  // pages donnent le même total, et le détail des murs refait la somme.
  const round = (v) => (v === null ? null : Math.round(v * 100) / 100),
    treated = row.zones.filter((z) => z.treat);
  if (treated.length && treated.every((z) => z.action === 'mixte')) {
    const parts = r.surfaces[row.key]?.parts || [],
      dep = C.partsArea(parts),
      ok =
        treated.every((z) => z.valid) &&
        row.treated !== null &&
        dep <= C.removableArea(treated) + 0.005;
    return [
      {
        net: round(row.net),
        dep: ok ? round(dep) : null,
        dec: ok ? round(Math.max(0, row.treated - dep)) : null,
        remove: true,
        clean: true,
        parts: parts.map(C.partText).filter(Boolean),
        support: [...new Set(treated.map(ficheSupport))].filter(Boolean).join(' / '),
      },
    ];
  }
  return row.zones.map((z, i) => {
    const q = z.valid ? round(z.net) : null,
      remove = !!z.treat && (z.action === 'deposer' || z.action === 'depnet'),
      clean = !!z.treat && z.action !== 'deposer';
    return {
      net: q,
      dep: !remove ? 0 : z.valid ? round(z.clear) : null,
      dec: clean ? q : 0,
      remove,
      clean,
      after: remove && clean,
      support: z.treat ? ficheSupport(z) : '',
      n: row.zones.length > 1 ? i + 1 : 0,
      height: z.height,
      deduction: z.deduction,
    };
  });
}
// La colonne « À faire » : un verbe quand toute la surface est concernée, sinon les m² de chacun.
function ficheDo(z) {
  const dep = '<span class="rp-r">',
    dec = '<span class="rp-c">';
  if (z.after) return dep + 'Déposer</span> puis ' + dec + 'décontaminer</span>';
  if (z.remove && z.clean)
    return (
      dep +
      (z.dep === 0 ? 'Dépose à préciser' : ficheM2(z.dep) + ' à déposer') +
      '</span><br>' +
      dec +
      ficheM2(z.dec) +
      ' à décontaminer</span>'
    );
  if (z.remove) return dep + 'Déposer</span>';
  return z.clean ? dec + 'Décontaminer</span>' : '<span class="rp-muted">Rien à prévoir</span>';
}
// Le cadre Sol / Murs / Plafond : la mesure de chaque famille, puis ce qu'il faut y faire.
function ficheTotals(m, zones, support) {
  const sum = (list, k) =>
    list.some((z) => z[k] === null) ? null : list.reduce((s, z) => s + z[k], 0);
  const cells = FICHE_FAMS.map(([fam, label]) => {
    const list = zones.filter((z) => z.fam === fam);
    if (!list.length) return '';
    const net = sum(list, 'net'),
      dep = sum(list, 'dep'),
      dec = sum(list, 'dec'),
      both = sum(
        list.filter((z) => z.after),
        'dep',
      ),
      remove = list.some((z) => z.remove),
      clean = list.some((z) => z.clean),
      same = (a, b) => a === b || (a !== null && b !== null && Math.abs(a - b) < 0.005),
      line = (k, text) => '<em class="rp-' + k + '">' + text + '</em>';
    let todo;
    if (!remove && !clean) todo = '<em>Rien à prévoir</em>';
    else if (net === null)
      todo = (remove ? line('r', 'À déposer') : '') + (clean ? line('c', 'À décontaminer') : '');
    else if (remove && clean && same(both, net))
      todo = line('r', 'À déposer') + line('c', 'puis à décontaminer');
    else if (clean && same(dec, net))
      todo =
        line('c', 'À décontaminer') +
        (dep > 0
          ? line('r', 'dont ' + rpM2(dep) + ' à déposer avant')
          : remove
            ? line('r', 'Dépose à préciser')
            : '');
    else if (!clean && same(dep, net)) todo = line('r', 'À déposer');
    else
      todo =
        (remove ? line('r', dep === 0 ? 'Dépose à préciser' : ficheM2(dep) + ' à déposer') : '') +
        (clean ? line('c', ficheM2(dec) + ' à décontaminer') : '') +
        (both > 0 ? '<em>dont ' + rpM2(both) + ' après dépose</em>' : '');
    const estimated = (fam === 'floor' && m.estimated) || (fam === 'ceiling' && m.ceilingEstimated),
      // Supports différents dans la pièce : ceux du sol et du plafond se lisent ici, ceux des
      // murs dans le détail.
      sup =
        support || fam === 'wall'
          ? ''
          : [...new Set(list.map((z) => z.support))].filter(Boolean).join(' / '),
      parts = fam === 'wall' ? [] : list.flatMap((z) => z.parts || []);
    return (
      '<div><small>' +
      label +
      (estimated ? ' (estimé)' : '') +
      '</small><b>' +
      ficheM2(net) +
      '</b>' +
      todo +
      [ficheParts(parts), sup]
        .filter(Boolean)
        .map((t) => '<i>' + esc(t) + '</i>')
        .join('') +
      '</div>'
    );
  }).filter(Boolean);
  return cells.length
    ? '<div class="rp-frame rp-room-surf"><div class="rp-room-tot">' +
        cells.join('') +
        '</div></div>'
    : '';
}
// Tableau à quatre colonnes : nom, mesures, quantité, à faire. Les lignes sont du HTML.
const ficheTable = (title, qty, rows) =>
  rows.length
    ? '<div class="rp-frame"><table class="rp-room-table"><colgroup><col><col><col><col></colgroup><thead><tr><th colspan="2">' +
      title +
      '</th><th>' +
      qty +
      '</th><th>À faire</th></tr></thead><tbody>' +
      rows
        .map(
          ([name, detail, amount, todo]) =>
            '<tr>' +
            (detail
              ? '<td class="is-name">' + name + '</td><td class="is-detail">' + detail
              : '<td class="is-name" colspan="2">' + name) +
            '</td><td class="is-qty">' +
            amount +
            '</td><td class="is-do">' +
            todo +
            '</td></tr>',
        )
        .join('') +
      '</tbody></table></div>'
    : '';
const ficheParts = (parts) =>
  parts?.length
    ? 'portions à déposer : ' + parts.map((t) => (/m²$/.test(t) ? t : t + ' m')).join(' + ')
    : '';
const ficheSize = (l, h) => esc(fmt(l)) + ' × ' + esc(fmt(h)) + ' m';
const ficheOpening = (o, deduct) =>
  '<small>' +
  (deduct ? 'moins ' : '') +
  (o.qty > 1 ? o.qty + ' × ' : '') +
  esc(lowerFirst(o.type || 'Ouverture')) +
  ' ' +
  ficheSize(o.width, o.height) +
  '</small>';
// Mur à plusieurs ouvertures : une ligne par type, « moins 3 fenêtres : 1,20 × 1,25 (× 2) · … ».
const FICHE_PLURALS = {
  'fenêtre de toit': 'fenêtres de toit',
  fenêtre: 'fenêtres',
  porte: 'portes',
  'porte-fenêtre': 'portes-fenêtres',
  passage: 'passages',
};
function ficheOpenings(list, deduct) {
  if (list.length < 2 && !(list[0]?.qty > 1)) return list.map((o) => ficheOpening(o, deduct));
  const types = new Map();
  for (const o of list) {
    const type = lowerFirst(o.type || 'Ouverture'),
      size = esc(fmt(o.width)) + '\u00a0×\u00a0' + esc(fmt(o.height)),
      sizes = types.get(type) || types.set(type, new Map()).get(type);
    sizes.set(size, (sizes.get(size) || 0) + (o.qty || 1));
  }
  return [...types].map(([type, sizes]) => {
    const n = [...sizes.values()].reduce((a, b) => a + b, 0),
      name =
        n === 1 ? type : FICHE_PLURALS[type] ? n + ' ' + FICHE_PLURALS[type] : n + ' × ' + type;
    return (
      '<small class="rp-room-op">' +
      (deduct ? 'moins ' : '') +
      esc(name) +
      (sizes.size > 1 ? '\u00a0: ' : ' ') +
      [...sizes]
        .map(([size, k]) => size + (k > 1 && sizes.size > 1 ? '\u00a0(×\u00a0' + k + ')' : ''))
        .join('\u00a0· ') +
      ' m</small>'
    );
  });
}
const RP_VPP =
  '<p class="rp-fine">BPU IMH : surfaces à décontaminer comptées en vide pour plein (ouvertures non déduites) ; surfaces à déposer, ouvertures déduites.</p>';
// Une ligne par mur (et par revêtement quand un mur en a plusieurs), puis les rampants.
function ficheWalls(r, m, support) {
  const ceilings = m.rows.filter((x) => x.key.startsWith('ceiling')),
    roofs = C.roofWindows(r),
    withCeiling = ceilings.length > 1 || roofs.length > 0 || !!C.roofOf(r),
    list = m.rows.filter((x) => x.wall).concat(withCeiling ? ceilings : []),
    rows = list.flatMap((w) =>
      ficheZones(r, w).map((z) => {
        const p = w.profile,
          // Pan calculé ou percé d'une fenêtre : cotes et support dans la colonne de détail.
          full = w.wall || !!C.roofOf(r) || roofs.length > 0,
          size = !w.wall
            ? full && w.panel
              ? ficheSize(w.panel.length, w.panel.width)
              : ''
            : z.n
              ? ficheSize(w.length, z.height)
              : p.points
                ? esc(fmt(w.length)) +
                  ' × ' +
                  esc(fmt(Math.min(...p.points.map((x) => x[1])))) +
                  ' à ' +
                  esc(fmt(p.max)) +
                  ' m'
                : p.sloped
                  ? esc(fmt(w.length)) + ' × ' + esc(fmt(p.start)) + ' à ' + esc(fmt(p.end)) + ' m'
                  : ficheSize(w.length, p.max);
        // Mur à plusieurs revêtements : la part d'ouvertures retirée de chacun, en m².
        const ops = z.n
          ? z.deduction > 0
            ? ['<small>moins ' + rpM2(z.deduction) + ' d’ouvertures</small>']
            : []
          : ficheOpenings(
              w.wall
                ? (r.openings || []).filter((o) => o.wall === w.key)
                : roofs
                    .filter((o) => o.pan === w.key && C.windowReady(o))
                    .map((o) => ({ ...o, type: 'Fenêtre de toit' })),
              r.deduct && !(r.vpp && z.clean),
            );
        const many = ops.some((t) => t.includes('rp-room-op'));
        return [
          esc(w.label) +
            (z.n ? ' <small>· zone ' + z.n + '</small>' : '') +
            // Rampants : pas de cotes, le support se lit à la suite du nom.
            (full || support || !z.support ? '' : ' <small>· ' + esc(z.support) + '</small>'),
          [
            [size, ...ops]
              .filter(Boolean)
              .map((t) => (t.includes('rp-room-op') ? t : '<span>' + t + '</span>'))
              .join(' '),
            ...[ficheParts(z.parts), support || !full ? '' : z.support]
              .filter(Boolean)
              .map(
                (t) => '<small' + (many ? ' class="rp-room-op"' : '') + '>' + esc(t) + '</small>',
              ),
          ]
            .filter(Boolean)
            .join(many ? '' : '\u00a0· '),
          ficheM2(z.net),
          ficheDo(z),
        ];
      }),
    );
  return (
    ficheTable(
      withCeiling ? 'Le détail des murs et du plafond' : 'Le détail des murs',
      'm²',
      rows,
    ) +
    (r.deduct === false && ((r.openings || []).length || roofs.length)
      ? '<p class="rp-fine">Ouvertures non déduites pour cette pièce (choix du relevé).</p>'
      : r.vpp && ((r.openings || []).length || roofs.length)
        ? RP_VPP
        : '')
  );
}
// Cage d'escalier : une ligne par partie, avec ses niveaux ; les murs ont une ligne par niveau.
function ficheStair(r, m, support) {
  const s = r.stair,
    names = {
      floorS: 'Marches',
      floorP: 'Paliers',
      ceilingS: 'Sous-face des marches',
      ceilingP: 'Plafond des paliers',
    },
    order = ['floorS', 'floorP', 'wall', 'ceilingS', 'ceilingP'],
    groups = new Map();
  for (const row of m.rows)
    for (const z of ficheZones(r, row)) {
      const part = row.wall ? 'wall' : row.key.split('_')[0],
        k = [part, row.wall ? row.niveau : '', z.remove, z.clean, z.after, z.support].join('|');
      if (!groups.has(k)) groups.set(k, { part, z: { ...z, net: 0, dep: 0, dec: 0 }, list: [] });
      const g = groups.get(k);
      for (const q of ['net', 'dep', 'dec'])
        g.z[q] = g.z[q] === null || z[q] === null ? null : g.z[q] + z[q];
      g.list.push({ row, z });
    }
  const lines = [...groups.values()].sort((a, b) => order.indexOf(a.part) - order.indexOf(b.part));
  const rows = lines.map((g) => {
    const one = ({ row, z }) => {
      const lv = s.levels.find((x) => x.lid === row.lid),
        sums = lv && C.stairLevelSums(s, lv);
      if (row.wall)
        return (
          '<small>' +
          esc(row.letter || row.label) +
          ' ' +
          ficheSize(row.length, z.n ? z.height : row.profile.max).replace(/ m$/, '') +
          '</small>'
        );
      return (
        esc(row.niveau || '') +
        ' ' +
        (g.part.endsWith('S') && sums?.steps
          ? sums.steps + ' × ' + esc(fmt(row.net / sums.steps)) + ' m²'
          : rpM2(row.net))
      );
    };
    const lv = g.part === 'wall' && s.levels.find((x) => x.lid === g.list[0].row.lid),
      letters = new Set(g.list.map((x) => x.row.letter)),
      ops = lv ? C.stairLevelSums(s, lv).openings.filter((o) => letters.has(o.letter)) : [];
    return [
      lv ? 'Murs ' + esc(lv.name) : names[g.part] || esc(g.list[0].row.label),
      g.list.map((x) => '<span>' + one(x) + '</span>').join('\u00a0· ') +
        ops
          .map(
            (o) =>
              ' <span>' +
              ficheOpening(
                { type: o.type, width: o.w, height: o.h, qty: o.n },
                !(r.vpp && g.z.clean),
              ) +
              ' <small>(' +
              esc(o.letter) +
              ')</small></span>',
          )
          .join('') +
        (support || !g.z.support
          ? ''
          : '<small class="rp-room-sup">' + esc(g.z.support) + '</small>'),
      ficheM2(g.z.net),
      ficheDo(g.z),
    ];
  });
  // Ouvertures notées qui ne sont dans aucune ligne de mur : sans dimensions, ou mur non mesuré.
  const others = s.levels.flatMap((lv) => {
    const sums = C.stairLevelSums(s, lv),
      measured = new Set(sums.walls.map((w) => w.letter));
    return sums.listed
      .filter((o) => !o.sized || !measured.has(o.letter))
      .map(
        (o) =>
          (o.n > 1 ? o.n + ' × ' : '') +
          lowerFirst(o.type) +
          ' (' +
          lv.name +
          ', mur ' +
          o.letter +
          (o.sized ? '' : ', dimensions non relevées') +
          ')',
      );
  });
  return rows.length
    ? ficheTable('Le détail', 'm²', rows) +
        (others.length
          ? '<p class="rp-fine">Ouvertures non déduites : ' + esc(others.join(' · ')) + '.</p>'
          : '') +
        '<p class="rp-fine">Marches comptées ' +
        esc(fmt(s.perStep)) +
        ' m² chacune' +
        (s.ceilingSame ? ', même surface en sous-face' : '') +
        ' ; murs = longueur × hauteur prise au milieu du mur.</p>' +
        (r.vpp ? RP_VPP : '')
    : '';
}
// « Dans la pièce » : déblais, éléments, mobilier et quantités, avec leur action s'il y en a une.
function ficheContent(x, listed) {
  const kinds = {
      Élément: '',
      'Meuble rattaché': 'mobilier fixe',
      'Meuble libre': 'mobilier libre',
      Quantité: '',
      // Déjà dans le détail des murs, sauf pour une pièce sans détail.
      ...(listed ? {} : { Menuiserie: '' }),
    },
    order = ['Quantité', 'Élément', 'Meuble rattaché', 'Meuble libre', 'Menuiserie'];
  const items = x.lines
    .filter((l) => l.categorie in kinds)
    .sort((a, b) => order.indexOf(a.categorie) - order.indexOf(b.categorie))
    .map((l) => {
      const act =
          l.categorie === 'Élément'
            ? C.ELEMENT_ACTIONS.find((a) => l.libelle.endsWith(' — ' + a)) || ''
            : '',
        name = act ? l.libelle.slice(0, -(act.length + 3)) : l.libelle,
        note = l.note && l.note !== 'À compléter' ? l.note : '';
      return {
        name:
          esc(name) + (kinds[l.categorie] ? ' <small>· ' + kinds[l.categorie] + '</small>' : ''),
        note: [encastreText(l), note && esc(note)].filter(Boolean).join(' · '),
        qty:
          l.unite === 'u' && Number.isInteger(l.quantite)
            ? String(l.quantite)
            : l.unite === 'm³' && l.quantite !== null
              ? esc(fmt(l.quantite)) + ' m³'
              : rpQty(l),
        act: act
          ? '<span class="' +
            (act === 'Déposer' ? 'rp-r' : act === 'Décontaminer' ? 'rp-c' : '') +
            '">' +
            esc(act) +
            '</span>'
          : '',
      };
    });
  // Beaucoup de mobilier : deux colonnes, pour que la fiche tienne sur sa page.
  if (items.length > 7)
    return synthFrame(
      'is-list',
      'Dans la pièce',
      '<div class="rp-room-items">' +
        items
          .map(
            (i) =>
              '<div><span>' +
              i.name +
              (i.act ? ' ' + i.act : '') +
              (i.note ? '<small class="rp-room-sup">' + i.note + '</small>' : '') +
              '</span><b>' +
              i.qty +
              '</b></div>',
          )
          .join('') +
        '</div>',
    );
  return ficheTable(
    'Dans la pièce',
    'Quantité',
    items.map((i) => [i.name, i.note, i.qty, i.act]),
  );
}
function ficheHumidity(x) {
  const ls = x.lines.filter((l) => l.categorie === 'Humidité');
  return ls.length
    ? synthFrame(
        'is-list',
        'Relevés d’humidité',
        '<div class="rp-room-items">' +
          ls
            .map(
              (l, i) =>
                '<div><span><i class="rp-hum-num">' +
                (i + 1) +
                '</i> ' +
                esc(l.libelle) +
                '</span><b>' +
                rpQty(l) +
                '</b></div>',
            )
            .join('') +
          '</div>',
      )
    : '';
}
const ficheSuspicion = (y, r) =>
  [
    C.suspicionOuLabel(y.ou, r),
    y.materiau,
    [y.suite, [y.resultat, suspValeur(y)].filter(Boolean).join(' ')].filter(Boolean).join(' · '),
  ]
    .filter(Boolean)
    .join(' — ');
// Bandeau du haut : suspicions et résultats positifs, constats à surveiller, relevé incomplet.
function ficheAlerts(x) {
  const out = [];
  for (const y of x.r.suspicions || []) {
    const res = String(y.resultat || '').toLowerCase();
    if (/n[ée]gatif/.test(res)) continue;
    out.push([
      y.polluant + ' : ' + (/positif/.test(res) ? 'confirmé' : 'suspicion') + '.',
      ficheSuspicion(y, x.r),
    ]);
  }
  for (const [, phrase] of RP_WATCH)
    if (noteHas(rpNotes(x.r), phrase)) out.push([phrase + '.', '']);
  if (!x.complete) out.push(['Relevé à compléter.', x.reason || '']);
  return synthFrame(
    'is-warn',
    out.length > 1 ? 'Points d’attention' : 'Point d’attention',
    out.length
      ? '<div class="rp-room-warn">' +
          out
            .map(
              ([b, t]) =>
                '<p><b>' + esc(b) + '</b>' + (t ? ' ' + esc(t.replace(/\.?$/, '.')) : '') + '</p>',
            )
            .join('') +
          '</div>'
      : '',
  );
}
// Enfumage écrit en mots ; dans une cage d'escalier, niveau par niveau s'ils diffèrent.
function ficheSmoke(r) {
  if (r.shape !== 'stair') return Number.isInteger(r.enfumage) ? C.ENFUMAGE[r.enfumage] : '';
  const lv = r.stair.levels.filter((l) => Number.isInteger(l.smoke));
  return lv.length < 4 && new Set(lv.map((l) => l.smoke)).size > 1
    ? lv.map((l) => l.name + ' ' + lowerFirst(C.ENFUMAGE[l.smoke])).join(', ')
    : stairSmokeRange(r);
}
function fichePhoto(r) {
  const photos = r.photos || [],
    key = photos.find((ph) => ph.key) || photos[0];
  if (!key) return '';
  const about = key.note || (key.tag ? photoTagLabel(r, key.tag) : '');
  return (
    '<div class="rp-frame rp-keyph"><h2>La photo' +
    (about ? ' <small>· ' + esc(about) + '</small>' : '') +
    (photos.length > 1
      ? '<small class="rp-keyph-n">' +
        (photos.length - 1) +
        (photos.length > 2 ? ' autres' : ' autre') +
        ' au dossier photo</small>'
      : '') +
    '</h2><div class="rp-img">' +
    photoPdfImg(key) +
    '</div></div>'
  );
}
// head : { mission, appel } du dossier ; idx et count : « Pièce 2 sur 12 ».
export function fichePage(x, idx, count, head) {
  const r = x.r,
    stair = r.shape === 'stair',
    m = C.measure(r),
    rdv = head.appel.rdv ? rpDate(head.appel.rdv).replace(/ à .*/, '') : '',
    zones = m.error
      ? []
      : m.rows.flatMap((row) => ficheZones(r, row).map((z) => ({ ...z, fam: ficheFam(row.key) }))),
    supports = [...new Set(zones.filter((z) => z.support).map((z) => z.support))],
    // Un seul support pour toute la pièce : écrit une fois. Sinon, à côté de chaque surface.
    support = supports.length === 1 ? supports[0] : '',
    alone = supports.length < 2,
    detail = x.complete && zones.length > 0,
    ref = x.lines.filter((l) => l.categorie === 'Mesure' && l.quantite !== null),
    // Notes de la pièce, puis celles des niveaux d'une cage d'escalier.
    notes = x.lines
      .filter((l) => l.categorie === 'Note')
      .map((l) =>
        l.libelle === 'Note de la pièce'
          ? l.note
          : l.libelle.replace(/^Note · /, '') + ' : ' + l.note,
      ),
    negative = (r.suspicions || []).filter((y) => /n[ée]gatif/i.test(y.resultat || '')),
    photo = fichePhoto(r);
  const cells = [
    ['Enfumage', ficheSmoke(r)],
    ...(x.complete && !stair
      ? [
          [
            'Hauteur',
            r.h > 0 && r.shape !== 'facade'
              ? (C.roofOf(r)
                  ? fmt(Math.min(...m.rows.filter((w) => w.wall).map((w) => w.profile.start))) +
                    ' à '
                  : '') +
                fmt(r.h) +
                ' m'
              : '',
          ],
          ...ref
            .filter((l) => !/^(Sol|Plafond|Murs)/.test(l.libelle))
            .map((l) => [l.libelle, fmt(l.quantite) + ' ' + l.unite]),
        ]
      : []),
    ['Support', support],
  ].filter(([, v]) => v);
  const plan = stair
    ? stairSketchSvg(r)
    : x.complete ||
        r.free?.points?.length ||
        // Seul le plafond attend une mesure : le plan au sol est déjà juste.
        (C.ceilingIssues(r).length && !C.geometry(r).error)
      ? reportPlan(r)
      : '<p class="rp-muted">Plan en attente de mesures.</p>';
  const smoke = synthSmoke(r);
  return (
    '<section class="rp-page rp-room"' +
    (Number.isInteger(smoke) ? ' style="--rp-smoke:' + SP_PRINT_SMOKE[smoke] + '"' : '') +
    '><header class="rp-top rp-syn-head"><div><h1>' +
    esc(r.name || 'Pièce') +
    '</h1>' +
    (x.place ? '<div class="rp-sub">' + esc(x.place) + '</div>' : '') +
    '</div><div class="rp-ref">Pièce <b>' +
    (idx + 1) +
    ' sur ' +
    count +
    '</b><br>' +
    (head.mission.ref ? 'Mission <b>' + esc(head.mission.ref) + '</b><br>' : '') +
    (rdv ? 'Visite le <b>' + esc(rdv) + '</b>' : '') +
    '</div></header>' +
    ficheAlerts(x) +
    '<div class="rp-vis' +
    (photo ? '' : ' is-solo') +
    '">' +
    synthFrame('', 'Le plan', '<div class="rp-plan rp-plan-big">' + plan + '</div>') +
    photo +
    '</div>' +
    ficheTotals(m, zones, alone) +
    synthFrame(
      '',
      'La pièce',
      cells.length
        ? '<div class="rp-syn-ids">' +
            cells
              .map(([k, v]) => '<div><small>' + esc(k) + '</small><b>' + esc(v) + '</b></div>')
              .join('') +
            '</div>'
        : '',
    ) +
    (detail ? (stair ? ficheStair : ficheWalls)(r, m, alone) : '') +
    ficheHumidity(x) +
    ficheContent(x, detail) +
    synthFrame(
      '',
      'Résultats négatifs',
      negative.length
        ? '<div class="rp-room-warn">' +
            negative
              .map((y) => '<p><b>' + esc(y.polluant) + '</b> ' + esc(ficheSuspicion(y, r)) + '</p>')
              .join('') +
            '</div>'
        : '',
    ) +
    synthFrame(
      'is-notes',
      'Notes',
      notes.length ? notes.map((n) => '<p>' + esc(n) + '</p>').join('') : '',
    ) +
    '</section>'
  );
}
// Une page par pièce : le plan est recadré au plus près, puis, si la fiche déborde, les lignes se
// resserrent et le plan rapetisse. À appeler rapport affiché et photos chargées.
export function fitRoomPages() {
  const old = reportBox.getAttribute('style');
  reportBox.style.cssText =
    'display:block;position:absolute;left:-10000px;top:0;width:184mm;visibility:hidden';
  for (const room of reportBox.querySelectorAll('.rp-room')) {
    const svg = room.querySelector('.rp-plan-big svg');
    if (svg) {
      const bb = svg.getBBox(),
        pad = 7;
      if (bb.width > 0 && bb.height > 0)
        svg.setAttribute(
          'viewBox',
          [bb.x - pad, bb.y - pad, bb.width + 2 * pad, bb.height + 2 * pad]
            .map((v) => Math.round(v * 10) / 10)
            .join(' '),
        );
    }
    const box = () => room.getBoundingClientRect(),
      over = () => box().height / (box().width / 184) - 268;
    if (over() <= 0) continue;
    // Resserrer, puis réduire le plan (jamais sous 34 mm), puis écrire un peu plus petit.
    const plan = parseFloat(getComputedStyle(room).getPropertyValue('--rp-room-plan'));
    let left = 0;
    for (const step of ['is-tight', 'is-dense']) {
      room.classList.add(step);
      left = over();
      if (left <= plan - 34) break;
    }
    if (left > plan - 34)
      room.classList.remove('is-tight', 'is-dense'); // deux pages de toute façon : garder l'air
    else if (left > 0) room.style.setProperty('--rp-room-plan', plan - left - 0.5 + 'mm');
  }
  if (old === null) reportBox.removeAttribute('style');
  else reportBox.setAttribute('style', old);
}
